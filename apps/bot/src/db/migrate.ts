import type Database from "better-sqlite3";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_MIGRATIONS_PATH = join(dirname(fileURLToPath(import.meta.url)), "migrations");

interface AppliedMigrationRow {
  version: string;
}

export function runMigrations(db: Database.Database, migrationsPath = DEFAULT_MIGRATIONS_PATH): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);

  const appliedRows = db.prepare("SELECT version FROM schema_migrations").all() as AppliedMigrationRow[];
  const appliedVersions = new Set(appliedRows.map((row) => row.version));

  const migrationFiles = readdirSync(migrationsPath)
    .filter((fileName) => extname(fileName) === ".sql")
    .sort();

  const insertMigration = db.prepare("INSERT INTO schema_migrations (version) VALUES (?)");

  for (const fileName of migrationFiles) {
    if (appliedVersions.has(fileName)) {
      continue;
    }

    const sql = readFileSync(join(migrationsPath, fileName), "utf8");
    db.exec(sql);
    insertMigration.run(fileName);
  }
}
