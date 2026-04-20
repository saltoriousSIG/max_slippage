import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db/connection.js";
import { runMigrations } from "./db/migrate.js";
import { createAppContext } from "./runtime/context.js";
import { startWebhookServer } from "./server/webhookServer.js";
import { startWorkerRuntime } from "./workers/runtime.js";

initializeEnv();

async function main(): Promise<void> {
  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  runMigrations(db);

  const context = createAppContext(config, db);
  const webhookServer = await startWebhookServer(context);

  let isShuttingDown = false;

  const shutdown = async (signal: string) => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    console.log(`[bot] received ${signal}, shutting down`);
    await webhookServer.close();
    db.close();
    process.exit(0);
  };

  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  await Promise.all([startWorkerRuntime(context)]);
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  console.error(`[bot] fatal startup error: ${message}`);
  process.exit(1);
});

function initializeEnv(): void {
  for (const candidate of resolveEnvCandidates()) {
    if (!existsSync(candidate)) {
      continue;
    }

    loadDotenv({ path: candidate });
    return;
  }
}

function resolveEnvCandidates(): string[] {
  const currentDir = dirname(fileURLToPath(import.meta.url));

  return [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "..", ".env"),
    resolve(process.cwd(), "..", "..", ".env"),
    resolve(currentDir, "..", "..", "..", ".env")
  ];
}
