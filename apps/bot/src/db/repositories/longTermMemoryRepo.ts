import type Database from "better-sqlite3";
import type { LongTermMemory, MemorySourceKind } from "../../domain/types.js";

interface LongTermMemoryRow {
  id: number;
  memory_key: string;
  source_kind: MemorySourceKind;
  summary: string;
  keywords: string | null;
  importance: number;
  user_id: string | null;
  interaction_id: number | null;
  metadata_json: string | null;
  created_at: string;
  updated_at: string;
}

interface UpsertMemoryIdRow {
  id: number;
}

export class LongTermMemoryRepository {
  private readonly upsertMemoryStmt;
  private readonly selectIdByMemoryKeyStmt;
  private readonly deleteVectorStmt;
  private readonly insertVectorStmt;
  private readonly upsertVectorTx;
  private readonly listNearestStmt;
  private readonly listRecentStmt;

  constructor(private readonly db: Database.Database) {
    this.upsertMemoryStmt = this.db.prepare(`
      INSERT INTO long_term_memories (
        memory_key,
        source_kind,
        summary,
        keywords,
        importance,
        user_id,
        interaction_id,
        metadata_json,
        created_at,
        updated_at
      ) VALUES (
        @memory_key,
        @source_kind,
        @summary,
        @keywords,
        @importance,
        @user_id,
        @interaction_id,
        @metadata_json,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      )
      ON CONFLICT(memory_key) DO UPDATE SET
        summary = excluded.summary,
        keywords = excluded.keywords,
        importance = excluded.importance,
        user_id = excluded.user_id,
        interaction_id = excluded.interaction_id,
        metadata_json = excluded.metadata_json,
        updated_at = excluded.updated_at
      RETURNING id
    `);

    this.selectIdByMemoryKeyStmt = this.db.prepare(`
      SELECT id
      FROM long_term_memories
      WHERE memory_key = ?
      LIMIT 1
    `);

    this.deleteVectorStmt = this.db.prepare(`
      DELETE FROM long_term_memory_vectors
      WHERE rowid = ?
    `);

    this.insertVectorStmt = this.db.prepare(`
      INSERT INTO long_term_memory_vectors (rowid, embedding)
      VALUES (CAST(? AS INTEGER), ?)
    `);

    this.upsertVectorTx = this.db.transaction((id: number, embeddingJson: string) => {
      this.deleteVectorStmt.run(id);
      this.insertVectorStmt.run(id, embeddingJson);
    });

    this.listNearestStmt = this.db.prepare(`
      SELECT
        m.id,
        m.memory_key,
        m.source_kind,
        m.summary,
        m.keywords,
        m.importance,
        m.user_id,
        m.interaction_id,
        m.metadata_json,
        m.created_at,
        m.updated_at
      FROM long_term_memory_vectors AS v
      JOIN long_term_memories AS m
        ON m.id = v.rowid
      WHERE v.embedding MATCH ?
        AND k = ?
      ORDER BY v.distance ASC
    `);

    this.listRecentStmt = this.db.prepare(`
      SELECT
        id,
        memory_key,
        source_kind,
        summary,
        keywords,
        importance,
        user_id,
        interaction_id,
        metadata_json,
        created_at,
        updated_at
      FROM long_term_memories
      ORDER BY created_at DESC
      LIMIT ?
    `);
  }

  upsert(input: {
    memoryKey: string;
    sourceKind: MemorySourceKind;
    summary: string;
    keywords: string[];
    embedding: number[];
    importance: number;
    userId: string | null;
    interactionId: number | null;
    metadataJson: string | null;
  }): void {
    const row = this.upsertMemoryStmt.get({
      memory_key: input.memoryKey,
      source_kind: input.sourceKind,
      summary: input.summary,
      keywords: input.keywords.length > 0 ? input.keywords.join(",") : null,
      importance: input.importance,
      user_id: input.userId,
      interaction_id: input.interactionId,
      metadata_json: input.metadataJson
    }) as UpsertMemoryIdRow | undefined;

    const id = Number(row?.id ?? this.resolveIdByMemoryKey(input.memoryKey));
    if (!Number.isInteger(id)) {
      throw new Error(`Invalid long-term memory id for key=${input.memoryKey}`);
    }

    this.upsertVectorTx(id, JSON.stringify(input.embedding));
  }

  listNearest(embedding: number[], limit = 6): LongTermMemory[] {
    const rows = this.listNearestStmt.all(JSON.stringify(embedding), limit) as LongTermMemoryRow[];
    return rows.map(mapLongTermMemoryRow);
  }

  listRecent(limit = 300): LongTermMemory[] {
    const rows = this.listRecentStmt.all(limit) as LongTermMemoryRow[];
    return rows.map(mapLongTermMemoryRow);
  }

  private resolveIdByMemoryKey(memoryKey: string): number {
    const row = this.selectIdByMemoryKeyStmt.get(memoryKey) as UpsertMemoryIdRow | undefined;
    if (!row) {
      throw new Error(`Failed to resolve long-term memory id for key=${memoryKey}`);
    }

    return Number(row.id);
  }
}

function mapLongTermMemoryRow(row: LongTermMemoryRow): LongTermMemory {
  return {
    id: row.id,
    memoryKey: row.memory_key,
    sourceKind: row.source_kind,
    summary: row.summary,
    keywords: row.keywords ? splitKeywords(row.keywords) : [],
    importance: row.importance,
    userId: row.user_id,
    interactionId: row.interaction_id,
    metadataJson: row.metadata_json,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function splitKeywords(raw: string): string[] {
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}
