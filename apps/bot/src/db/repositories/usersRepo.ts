import type Database from "better-sqlite3";
import type { Platform, UserRecord } from "../../domain/types.js";
import { nowIso } from "../../utils/time.js";

interface UserRow {
  id: string;
  platform: Platform;
  platform_user_id: string;
  username: string | null;
  display_name: string | null;
  bio: string | null;
  profile_summary: string | null;
  pfp_url: string | null;
  follower_count: number | null;
  following_count: number | null;
  profile_raw_json: string | null;
  last_bot_reply_at: string | null;
  last_bot_reply_message_id: string | null;
  last_bot_reply_parent_message_id: string | null;
  last_bot_reply_interaction_id: number | null;
}

export interface UpsertUserInput {
  platform: Platform;
  platformUserId: string;
  username: string | null;
  profileJson: string | null;
  userId?: string;
  displayName?: string | null;
  bio?: string | null;
  profileSummary?: string | null;
  pfpUrl?: string | null;
  followerCount?: number | null;
  followingCount?: number | null;
}

export class UsersRepository {
  private readonly getByPlatformStmt;
  private readonly getByUserIdStmt;
  private readonly upsertStmt;
  private readonly markRepliedStmt;
  private readonly updateMemorySummaryStmt;

  constructor(private readonly db: Database.Database) {
    this.getByPlatformStmt = this.db.prepare(`
      SELECT
        id,
        platform,
        platform_user_id,
        username,
        display_name,
        bio,
        profile_summary,
        pfp_url,
        follower_count,
        following_count,
        profile_raw_json,
        last_bot_reply_at,
        last_bot_reply_message_id,
        last_bot_reply_parent_message_id,
        last_bot_reply_interaction_id
      FROM users
      WHERE platform = ?
        AND platform_user_id = ?
      LIMIT 1
    `);

    this.getByUserIdStmt = this.db.prepare(`
      SELECT
        id,
        platform,
        platform_user_id,
        username,
        display_name,
        bio,
        profile_summary,
        pfp_url,
        follower_count,
        following_count,
        profile_raw_json,
        last_bot_reply_at,
        last_bot_reply_message_id,
        last_bot_reply_parent_message_id,
        last_bot_reply_interaction_id
      FROM users
      WHERE id = ?
      LIMIT 1
    `);

    this.upsertStmt = this.db.prepare(`
      INSERT INTO users (
        id,
        platform,
        platform_user_id,
        username,
        display_name,
        bio,
        profile_summary,
        pfp_url,
        follower_count,
        following_count,
        profile_raw_json,
        created_at,
        updated_at,
        last_seen_at
      ) VALUES (
        @id,
        @platform,
        @platform_user_id,
        @username,
        @display_name,
        @bio,
        @profile_summary,
        @pfp_url,
        @follower_count,
        @following_count,
        @profile_raw_json,
        @now,
        @now,
        @now
      )
      ON CONFLICT(id) DO UPDATE SET
        platform = excluded.platform,
        platform_user_id = excluded.platform_user_id,
        username = COALESCE(excluded.username, users.username),
        display_name = COALESCE(excluded.display_name, users.display_name),
        bio = COALESCE(excluded.bio, users.bio),
        profile_summary = COALESCE(excluded.profile_summary, users.profile_summary),
        pfp_url = COALESCE(excluded.pfp_url, users.pfp_url),
        follower_count = COALESCE(excluded.follower_count, users.follower_count),
        following_count = COALESCE(excluded.following_count, users.following_count),
        profile_raw_json = COALESCE(excluded.profile_raw_json, users.profile_raw_json),
        updated_at = excluded.updated_at,
        last_seen_at = excluded.last_seen_at
    `);

    this.markRepliedStmt = this.db.prepare(`
      UPDATE users
      SET
        last_bot_reply_at = @last_bot_reply_at,
        last_bot_reply_message_id = @last_bot_reply_message_id,
        last_bot_reply_parent_message_id = @last_bot_reply_parent_message_id,
        last_bot_reply_interaction_id = @last_bot_reply_interaction_id,
        updated_at = @updated_at
      WHERE id = @id
    `);

    this.updateMemorySummaryStmt = this.db.prepare(`
      UPDATE users
      SET
        memory_summary = ?,
        updated_at = ?
      WHERE id = ?
    `);
  }

  upsert(input: UpsertUserInput): string {
    const existing = this.getByPlatformAccount(input.platform, input.platformUserId);
    const userId = existing?.userId ?? input.userId ?? `${input.platform}:${input.platformUserId}`;
    const now = nowIso();

    this.upsertStmt.run({
      id: userId,
      platform: input.platform,
      platform_user_id: input.platformUserId,
      username: input.username,
      display_name: input.displayName ?? null,
      bio: input.bio ?? null,
      profile_summary: input.profileSummary ?? null,
      pfp_url: input.pfpUrl ?? null,
      follower_count: input.followerCount ?? null,
      following_count: input.followingCount ?? null,
      profile_raw_json: input.profileJson,
      now
    });

    return userId;
  }

  getByPlatformAccount(platform: Platform, platformUserId: string): UserRecord | null {
    const row = this.getByPlatformStmt.get(platform, platformUserId) as UserRow | undefined;
    return row ? mapRow(row) : null;
  }

  getByUserId(userId: string): UserRecord | null {
    const row = this.getByUserIdStmt.get(userId) as UserRow | undefined;
    return row ? mapRow(row) : null;
  }

  markReplied(input: {
    userId: string;
    messageId: string;
    parentMessageId: string | null;
    interactionId: number | null;
  }): void {
    const now = nowIso();
    this.markRepliedStmt.run(
      {
        id: input.userId,
        last_bot_reply_at: now,
        last_bot_reply_message_id: input.messageId,
        last_bot_reply_parent_message_id: input.parentMessageId,
        last_bot_reply_interaction_id: input.interactionId,
        updated_at: now
      }
    );
  }

  updateMemorySummary(userId: string, memorySummary: string): void {
    this.updateMemorySummaryStmt.run(memorySummary, nowIso(), userId);
  }
}

function mapRow(row: UserRow): UserRecord {
  return {
    userId: row.id,
    platform: row.platform,
    platformUserId: row.platform_user_id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    profileSummary: row.profile_summary,
    pfpUrl: row.pfp_url,
    followerCount: row.follower_count,
    followingCount: row.following_count,
    profileRawJson: row.profile_raw_json,
    lastBotReplyAt: row.last_bot_reply_at,
    lastBotReplyMessageId: row.last_bot_reply_message_id,
    lastBotReplyParentMessageId: row.last_bot_reply_parent_message_id,
    lastBotReplyInteractionId: row.last_bot_reply_interaction_id
  };
}
