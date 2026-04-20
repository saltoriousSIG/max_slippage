import type Database from "better-sqlite3";
import type { Platform } from "../../domain/types.js";
import { nowIso } from "../../utils/time.js";

export type OutboxActionStatus = "running" | "completed" | "failed" | "cancelled";

export interface CreateOutboxActionInput {
  platform: Platform;
  actionKind: string;
  payloadJson: string;
  idempotencyKey: string | null;
}

export class OutboxActionsRepository {
  private readonly insertStmt;
  private readonly getByIdempotencyStmt;
  private readonly markRunningStmt;
  private readonly markCompletedStmt;
  private readonly markFailedStmt;

  constructor(private readonly db: Database.Database) {
    this.insertStmt = this.db.prepare(`
      INSERT INTO outbox_actions (
        platform,
        action_kind,
        payload_json,
        status,
        attempt_count,
        idempotency_key,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, 'running', 1, ?, ?, ?)
    `);

    this.getByIdempotencyStmt = this.db.prepare(`
      SELECT id
      FROM outbox_actions
      WHERE platform = ?
        AND action_kind = ?
        AND idempotency_key = ?
      LIMIT 1
    `);

    this.markRunningStmt = this.db.prepare(`
      UPDATE outbox_actions
      SET
        status = 'running',
        attempt_count = attempt_count + 1,
        payload_json = ?,
        last_error = NULL,
        updated_at = ?
      WHERE id = ?
    `);

    this.markCompletedStmt = this.db.prepare(`
      UPDATE outbox_actions
      SET
        status = 'completed',
        response_json = ?,
        last_error = NULL,
        updated_at = ?
      WHERE id = ?
    `);

    this.markFailedStmt = this.db.prepare(`
      UPDATE outbox_actions
      SET
        status = 'failed',
        last_error = ?,
        updated_at = ?
      WHERE id = ?
    `);
  }

  createRunning(input: CreateOutboxActionInput): number {
    const now = nowIso();
    if (input.idempotencyKey === null) {
      const result = this.insertStmt.run(
        input.platform,
        input.actionKind,
        input.payloadJson,
        input.idempotencyKey,
        now,
        now
      );

      return Number(result.lastInsertRowid);
    }

    try {
      const result = this.insertStmt.run(
        input.platform,
        input.actionKind,
        input.payloadJson,
        input.idempotencyKey,
        now,
        now
      );
      return Number(result.lastInsertRowid);
    } catch {
      const existing = this.getByIdempotencyStmt.get(
        input.platform,
        input.actionKind,
        input.idempotencyKey
      ) as { id: number } | undefined;

      if (!existing) {
        throw new Error("Failed to upsert outbox action idempotency key");
      }

      this.markRunningStmt.run(input.payloadJson, now, existing.id);
      return existing.id;
    }
  }

  markCompleted(id: number, responseJson: string | null): void {
    this.markCompletedStmt.run(responseJson, nowIso(), id);
  }

  markFailed(id: number, errorMessage: string): void {
    this.markFailedStmt.run(errorMessage, nowIso(), id);
  }
}
