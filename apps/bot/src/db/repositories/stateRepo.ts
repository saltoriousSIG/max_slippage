import type Database from "better-sqlite3";
import { nowIso } from "../../utils/time.js";

interface StateRow {
  state_value: string | null;
}

export class BotStateRepository {
  private readonly getStmt;
  private readonly upsertStmt;

  constructor(private readonly db: Database.Database) {
    this.getStmt = this.db.prepare(`
      SELECT state_value
      FROM bot_state
      WHERE state_key = ?
      LIMIT 1
    `);

    this.upsertStmt = this.db.prepare(`
      INSERT INTO bot_state (state_key, state_value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(state_key) DO UPDATE SET
        state_value = excluded.state_value,
        updated_at = excluded.updated_at
    `);
  }

  getString(key: string): string | null {
    const row = this.getStmt.get(key) as StateRow | undefined;
    return row?.state_value ?? null;
  }

  setString(key: string, value: string): void {
    this.upsertStmt.run(key, value, nowIso());
  }
}
