import Database from "better-sqlite3";
import { dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { load as loadSqliteVec } from "sqlite-vec";

export function openDatabase(pathToDb: string): Database.Database {
  const folder = dirname(pathToDb);
  mkdirSync(folder, { recursive: true });

  const db = new Database(pathToDb);

  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  try {
    loadSqliteVec(db);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown sqlite-vec load error";
    throw new Error(`Failed to load sqlite-vec extension: ${message}`);
  }

  return db;
}
