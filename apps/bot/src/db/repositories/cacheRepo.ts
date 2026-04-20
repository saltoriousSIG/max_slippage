import type Database from "better-sqlite3";
import { nowIso } from "../../utils/time.js";

interface CacheRow {
  payload_json: string;
  expires_at: string;
}

export class ApiCacheRepository {
  private readonly getStmt;
  private readonly upsertStmt;

  constructor(private readonly db: Database.Database) {
    this.getStmt = this.db.prepare(`
      SELECT payload_json, expires_at
      FROM api_cache
      WHERE cache_key = ?
      LIMIT 1
    `);

    this.upsertStmt = this.db.prepare(`
      INSERT INTO api_cache (cache_key, payload_json, expires_at, fetched_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        payload_json = excluded.payload_json,
        expires_at = excluded.expires_at,
        fetched_at = excluded.fetched_at
    `);
  }

  get(cacheKey: string): string | null {
    const row = this.getStmt.get(cacheKey) as CacheRow | undefined;
    if (!row) {
      return null;
    }

    if (row.expires_at <= nowIso()) {
      return null;
    }

    return row.payload_json;
  }

  getJson<T>(cacheKey: string): T | null {
    const raw = this.get(cacheKey);
    if (!raw) {
      return null;
    }

    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  set(cacheKey: string, payloadJson: string, ttlMs: number): void {
    const now = nowIso();
    const expiresAt = new Date(Date.now() + ttlMs).toISOString();
    this.upsertStmt.run(cacheKey, payloadJson, expiresAt, now);
  }

  setJson(cacheKey: string, payload: unknown, ttlMs: number): void {
    this.set(cacheKey, JSON.stringify(payload), ttlMs);
  }
}
