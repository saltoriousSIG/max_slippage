import type Database from "better-sqlite3";
import type {
  InteractionDecision,
  InteractionRecord,
  MentionEvent,
  Platform,
  TriggerType
} from "../../domain/types.js";

interface InteractionRow {
  id: number;
  direction: "inbound" | "outbound";
  interaction_type: "mention" | "reply" | "autopost" | "manual" | "system";
  trigger_type: TriggerType | null;
  platform: Platform;
  user_id: string | null;
  platform_user_id: string | null;
  message_id: string | null;
  parent_message_id: string | null;
  conversation_id: string | null;
  username_at_event: string | null;
  user_metrics_json: string | null;
  text: string;
  decision: InteractionDecision | null;
  decision_reason: string | null;
  metadata_json: string | null;
  created_at: string;
}

export class InteractionsRepository {
  private readonly insertInboundStmt;
  private readonly insertOutboundReplyStmt;
  private readonly insertOutboundAutopostStmt;
  private readonly getByPlatformMessageStmt;
  private readonly getByIdStmt;
  private readonly listUndecidedMentionsStmt;
  private readonly updateDecisionStmt;
  private readonly recentMessagesByUserStmt;

  constructor(private readonly db: Database.Database) {
    this.insertInboundStmt = this.db.prepare(`
      INSERT OR IGNORE INTO interactions (
        direction,
        interaction_type,
        trigger_type,
        platform,
        user_id,
        platform_user_id,
        message_id,
        parent_message_id,
        conversation_id,
        username_at_event,
        user_metrics_json,
        text,
        metadata_json
      ) VALUES (
        'inbound',
        'mention',
        @trigger_type,
        @platform,
        @user_id,
        @platform_user_id,
        @message_id,
        @parent_message_id,
        @conversation_id,
        @username_at_event,
        @user_metrics_json,
        @text,
        @metadata_json
      )
    `);

    this.insertOutboundReplyStmt = this.db.prepare(`
      INSERT INTO interactions (
        direction,
        interaction_type,
        platform,
        user_id,
        platform_user_id,
        message_id,
        parent_message_id,
        conversation_id,
        username_at_event,
        user_metrics_json,
        text,
        decision,
        decision_reason,
        metadata_json
      ) VALUES (
        'outbound',
        'reply',
        @platform,
        @user_id,
        @platform_user_id,
        @message_id,
        @parent_message_id,
        @conversation_id,
        @username_at_event,
        @user_metrics_json,
        @text,
        @decision,
        @decision_reason,
        @metadata_json
      )
    `);

    this.insertOutboundAutopostStmt = this.db.prepare(`
      INSERT INTO interactions (
        direction,
        interaction_type,
        platform,
        message_id,
        text,
        decision,
        decision_reason,
        metadata_json
      ) VALUES (
        'outbound',
        'autopost',
        @platform,
        @message_id,
        @text,
        @decision,
        @decision_reason,
        @metadata_json
      )
    `);

    this.getByPlatformMessageStmt = this.db.prepare(`
      SELECT
        id,
        direction,
        interaction_type,
        trigger_type,
        platform,
        user_id,
        platform_user_id,
        message_id,
        parent_message_id,
        conversation_id,
        username_at_event,
        user_metrics_json,
        text,
        decision,
        decision_reason,
        metadata_json,
        created_at
      FROM interactions
      WHERE platform = ?
        AND message_id = ?
      LIMIT 1
    `);

    this.getByIdStmt = this.db.prepare(`
      SELECT
        id,
        direction,
        interaction_type,
        trigger_type,
        platform,
        user_id,
        platform_user_id,
        message_id,
        parent_message_id,
        conversation_id,
        username_at_event,
        user_metrics_json,
        text,
        decision,
        decision_reason,
        metadata_json,
        created_at
      FROM interactions
      WHERE id = ?
      LIMIT 1
    `);

    this.listUndecidedMentionsStmt = this.db.prepare(`
      SELECT
        id,
        direction,
        interaction_type,
        trigger_type,
        platform,
        user_id,
        platform_user_id,
        message_id,
        parent_message_id,
        conversation_id,
        username_at_event,
        user_metrics_json,
        text,
        decision,
        decision_reason,
        metadata_json,
        created_at
      FROM interactions
      WHERE direction = 'inbound'
        AND interaction_type = 'mention'
        AND decision IS NULL
      ORDER BY created_at ASC
      LIMIT ?
    `);

    this.updateDecisionStmt = this.db.prepare(`
      UPDATE interactions
      SET
        decision = ?,
        decision_reason = ?
      WHERE id = ?
    `);

    this.recentMessagesByUserStmt = this.db.prepare(`
      SELECT text
      FROM interactions
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `);
  }

  recordInboundMention(
    mention: MentionEvent,
    options: {
      platform?: Platform;
      triggerType?: TriggerType;
      userId?: string | null;
      platformUserId?: string;
      messageId?: string;
      parentMessageId?: string | null;
      conversationId?: string | null;
      usernameAtEvent?: string | null;
      userMetricsJson?: string | null;
    } = {}
  ): number {
    const platform = options.platform ?? "farcaster";
    const triggerType = options.triggerType ?? "mention";
    const platformUserId = options.platformUserId ?? mention.author.fid.toString();
    const messageId = options.messageId ?? mention.castHash;
    const parentMessageId = options.parentMessageId ?? mention.parentCastHash;
    const conversationId = options.conversationId ?? mention.threadRootHash;
    const usernameAtEvent = options.usernameAtEvent ?? mention.author.username;
    const userMetricsJson =
      options.userMetricsJson ??
      (mention.author.followerCount !== null
        ? JSON.stringify({ followers: mention.author.followerCount })
        : null);

    const result = this.insertInboundStmt.run({
      platform,
      trigger_type: triggerType,
      user_id: options.userId ?? null,
      platform_user_id: platformUserId,
      message_id: messageId,
      parent_message_id: parentMessageId,
      conversation_id: conversationId,
      username_at_event: usernameAtEvent,
      user_metrics_json: userMetricsJson,
      text: mention.text,
      metadata_json: mention.author.profileRawJson
    });

    if (result.changes === 1) {
      return Number(result.lastInsertRowid);
    }

    const existing = this.getByPlatformMessageStmt.get(platform, messageId) as InteractionRow | undefined;
    if (!existing) {
      throw new Error("Failed to insert inbound interaction and could not locate existing row");
    }

    return existing.id;
  }

  recordOutboundReply(input: {
    userId: string | null;
    platform: Platform;
    messageId: string;
    parentMessageId: string | null;
    conversationId: string | null;
    platformUserId?: string;
    usernameAtEvent?: string | null;
    userMetricsJson?: string | null;
    text: string;
    metadataJson: string | null;
  }): number {
    const result = this.insertOutboundReplyStmt.run({
      platform: input.platform,
      user_id: input.userId,
      platform_user_id: input.platformUserId ?? null,
      message_id: input.messageId,
      parent_message_id: input.parentMessageId,
      conversation_id: input.conversationId,
      username_at_event: input.usernameAtEvent ?? null,
      user_metrics_json: input.userMetricsJson ?? null,
      text: input.text,
      decision: "respond",
      decision_reason: "bot_reply",
      metadata_json: input.metadataJson
    });

    return Number(result.lastInsertRowid);
  }

  recordOutboundAutopost(input: {
    platform?: Platform;
    messageId: string;
    text: string;
    metadataJson: string | null;
  }): number {
    const result = this.insertOutboundAutopostStmt.run({
      platform: input.platform ?? "farcaster",
      message_id: input.messageId,
      text: input.text,
      decision: "respond",
      decision_reason: "autonomous_post",
      metadata_json: input.metadataJson
    });

    return Number(result.lastInsertRowid);
  }

  getById(id: number): InteractionRecord | null {
    const row = this.getByIdStmt.get(id) as InteractionRow | undefined;
    return row ? mapInteractionRow(row) : null;
  }

  getByPlatformMessage(platform: Platform, messageId: string): InteractionRecord | null {
    const row = this.getByPlatformMessageStmt.get(platform, messageId) as InteractionRow | undefined;
    return row ? mapInteractionRow(row) : null;
  }

  listUndecidedMentions(limit = 25): InteractionRecord[] {
    const rows = this.listUndecidedMentionsStmt.all(limit) as InteractionRow[];
    return rows.map(mapInteractionRow);
  }

  setDecision(id: number, decision: InteractionDecision, reason: string): void {
    this.updateDecisionStmt.run(decision, reason, id);
  }

  listRecentMessagesByUserId(userId: string, limit = 8): string[] {
    const rows = this.recentMessagesByUserStmt.all(userId, limit) as Array<{ text: string }>;
    return rows.map((row) => row.text);
  }
}

function mapInteractionRow(row: InteractionRow): InteractionRecord {
  return {
    id: row.id,
    direction: row.direction,
    interactionType: row.interaction_type,
    triggerType: row.trigger_type,
    platform: row.platform,
    userId: row.user_id,
    platformUserId: row.platform_user_id,
    messageId: row.message_id,
    parentMessageId: row.parent_message_id,
    conversationId: row.conversation_id,
    usernameAtEvent: row.username_at_event,
    userMetricsJson: row.user_metrics_json,
    text: row.text,
    decision: row.decision,
    decisionReason: row.decision_reason,
    metadataJson: row.metadata_json,
    createdAt: row.created_at
  };
}
