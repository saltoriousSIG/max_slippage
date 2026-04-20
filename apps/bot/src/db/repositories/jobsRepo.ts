import type Database from "better-sqlite3";
import type { JobRecord, JobType } from "../../domain/types.js";
import { nowIso } from "../../utils/time.js";

interface JobRow {
  id: number;
  job_type: JobType;
  status: JobRecord["status"];
  run_at: string;
  attempt_count: number;
  max_attempts: number;
  payload_json: string | null;
  last_error: string | null;
  locked_at: string | null;
  locked_by: string | null;
  created_at: string;
  updated_at: string;
}

export class JobsRepository {
  private readonly insertStmt;
  private readonly hasActiveByTypeStmt;
  private readonly selectDueStmt;
  private readonly lockStmt;
  private readonly completeStmt;
  private readonly getByIdStmt;
  private readonly failAndRetryStmt;
  private readonly failFinalStmt;

  constructor(private readonly db: Database.Database) {
    this.insertStmt = this.db.prepare(`
      INSERT INTO jobs (
        job_type,
        status,
        run_at,
        payload_json,
        max_attempts,
        created_at,
        updated_at
      ) VALUES (?, 'pending', ?, ?, ?, ?, ?)
    `);

    this.hasActiveByTypeStmt = this.db.prepare(`
      SELECT 1
      FROM jobs
      WHERE job_type = ?
        AND status IN ('pending', 'running')
      LIMIT 1
    `);

    this.selectDueStmt = this.db.prepare(`
      SELECT
        id,
        job_type,
        status,
        run_at,
        attempt_count,
        max_attempts,
        payload_json,
        last_error,
        locked_at,
        locked_by,
        created_at,
        updated_at
      FROM jobs
      WHERE status = 'pending'
        AND run_at <= ?
      ORDER BY run_at ASC, id ASC
      LIMIT ?
    `);

    this.lockStmt = this.db.prepare(`
      UPDATE jobs
      SET
        status = 'running',
        attempt_count = attempt_count + 1,
        locked_at = ?,
        locked_by = ?,
        updated_at = ?
      WHERE id = ?
        AND status = 'pending'
    `);

    this.completeStmt = this.db.prepare(`
      UPDATE jobs
      SET
        status = 'completed',
        locked_at = NULL,
        locked_by = NULL,
        updated_at = ?
      WHERE id = ?
    `);

    this.getByIdStmt = this.db.prepare(`
      SELECT
        id,
        job_type,
        status,
        run_at,
        attempt_count,
        max_attempts,
        payload_json,
        last_error,
        locked_at,
        locked_by,
        created_at,
        updated_at
      FROM jobs
      WHERE id = ?
      LIMIT 1
    `);

    this.failAndRetryStmt = this.db.prepare(`
      UPDATE jobs
      SET
        status = 'pending',
        run_at = ?,
        last_error = ?,
        locked_at = NULL,
        locked_by = NULL,
        updated_at = ?
      WHERE id = ?
    `);

    this.failFinalStmt = this.db.prepare(`
      UPDATE jobs
      SET
        status = 'failed',
        last_error = ?,
        locked_at = NULL,
        locked_by = NULL,
        updated_at = ?
      WHERE id = ?
    `);
  }

  enqueue(jobType: JobType, runAtIso: string, payload: unknown = null, maxAttempts = 5): number {
    const now = nowIso();
    const payloadJson = payload === null ? null : JSON.stringify(payload);
    const result = this.insertStmt.run(jobType, runAtIso, payloadJson, maxAttempts, now, now);
    return Number(result.lastInsertRowid);
  }

  ensureActive(jobType: JobType, runAtIso: string, payload: unknown = null, maxAttempts = 5): number | null {
    const existing = this.hasActiveByTypeStmt.get(jobType) as { 1: number } | undefined;
    if (existing) {
      return null;
    }

    return this.enqueue(jobType, runAtIso, payload, maxAttempts);
  }

  claimDue(workerId: string, limit: number): JobRecord[] {
    const timestamp = nowIso();

    const tx = this.db.transaction(() => {
      const dueRows = this.selectDueStmt.all(timestamp, limit) as JobRow[];
      const claimed: JobRecord[] = [];

      for (const row of dueRows) {
        const result = this.lockStmt.run(timestamp, workerId, timestamp, row.id);
        if (result.changes !== 1) {
          continue;
        }

        claimed.push({
          id: row.id,
          jobType: row.job_type,
          status: "running",
          runAt: row.run_at,
          attemptCount: row.attempt_count + 1,
          maxAttempts: row.max_attempts,
          payloadJson: row.payload_json,
          lastError: row.last_error,
          lockedAt: timestamp,
          lockedBy: workerId,
          createdAt: row.created_at,
          updatedAt: timestamp
        });
      }

      return claimed;
    });

    return tx();
  }

  markCompleted(jobId: number): void {
    this.completeStmt.run(nowIso(), jobId);
  }

  markFailed(jobId: number, errorMessage: string, retryDelayMs: number): void {
    const row = this.getByIdStmt.get(jobId) as JobRow | undefined;
    if (!row) {
      return;
    }

    const timestamp = nowIso();
    if (row.attempt_count >= row.max_attempts) {
      this.failFinalStmt.run(errorMessage, timestamp, jobId);
      return;
    }

    const retryAt = new Date(Date.now() + retryDelayMs).toISOString();
    this.failAndRetryStmt.run(retryAt, errorMessage, timestamp, jobId);
  }
}
