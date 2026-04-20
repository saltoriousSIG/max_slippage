import type Database from "better-sqlite3";
import type { NewsItem } from "../../domain/types.js";

interface NewsRow {
  source: string;
  external_id: string;
  title: string;
  url: string;
  summary: string | null;
  categories: string | null;
  published_at: string;
  raw_json: string | null;
}

export class NewsRepository {
  private readonly upsertStmt;
  private readonly listRecentStmt;

  constructor(private readonly db: Database.Database) {
    this.upsertStmt = this.db.prepare(`
      INSERT INTO news_items (
        source,
        external_id,
        title,
        url,
        summary,
        categories,
        published_at,
        raw_json,
        ingested_at
      ) VALUES (
        @source,
        @external_id,
        @title,
        @url,
        @summary,
        @categories,
        @published_at,
        @raw_json,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      )
      ON CONFLICT(source, external_id) DO UPDATE SET
        title = excluded.title,
        url = excluded.url,
        summary = excluded.summary,
        categories = excluded.categories,
        published_at = excluded.published_at,
        raw_json = excluded.raw_json,
        ingested_at = excluded.ingested_at
    `);

    this.listRecentStmt = this.db.prepare(`
      SELECT
        source,
        external_id,
        title,
        url,
        summary,
        categories,
        published_at,
        raw_json
      FROM news_items
      ORDER BY published_at DESC
      LIMIT ?
    `);
  }

  upsertItems(items: NewsItem[]): number {
    const write = this.db.transaction((rows: NewsItem[]) => {
      let changes = 0;
      for (const item of rows) {
        const result = this.upsertStmt.run({
          source: item.source,
          external_id: item.externalId,
          title: item.title,
          url: item.url,
          summary: item.summary,
          categories: item.categories,
          published_at: item.publishedAt,
          raw_json: item.rawJson
        });
        changes += result.changes;
      }

      return changes;
    });

    return write(items);
  }

  listRecent(limit = 40): NewsItem[] {
    const rows = this.listRecentStmt.all(limit) as NewsRow[];
    return rows.map((row) => ({
      source: row.source,
      externalId: row.external_id,
      title: row.title,
      url: row.url,
      summary: row.summary,
      categories: row.categories,
      publishedAt: row.published_at,
      rawJson: row.raw_json
    }));
  }
}
