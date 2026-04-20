import type { MentionEvent, Platform, TimelineCast, UserProfile } from "../domain/types.js";

export type ActionKind =
  | "fetch_mentions"
  | "fetch_timeline"
  | "get_profile"
  | "publish_post"
  | "publish_reply";

export type ActionRequest =
  | {
      platform: Platform;
      kind: "fetch_mentions";
      payload: { cursor: string | null };
      actorId?: string;
      idempotencyKey?: string;
    }
  | {
      platform: Platform;
      kind: "fetch_timeline";
      payload: { cursor: string | null };
      actorId?: string;
      idempotencyKey?: string;
    }
  | {
      platform: Platform;
      kind: "get_profile";
      payload: { platformUserId: string };
      actorId?: string;
      idempotencyKey?: string;
    }
  | {
      platform: Platform;
      kind: "publish_post";
      payload: { text: string };
      actorId?: string;
      idempotencyKey?: string;
    }
  | {
      platform: Platform;
      kind: "publish_reply";
      payload: { text: string; replyToMessageId: string };
      actorId?: string;
      idempotencyKey?: string;
    };

export type ActionRequestByKind<K extends ActionKind> = Extract<ActionRequest, { kind: K }>;

export interface ActionResultMap {
  fetch_mentions: { items: MentionEvent[]; nextCursor: string | null };
  fetch_timeline: { items: TimelineCast[]; nextCursor: string | null };
  get_profile: { profile: UserProfile | null };
  publish_post: { platformMessageId: string; rawJson: string | null };
  publish_reply: { platformMessageId: string; rawJson: string | null };
}

export type ActionResultByKind<K extends ActionKind> = ActionResultMap[K];

export type PlatformCapabilities = Record<ActionKind, boolean>;

export function createCapabilities(overrides: Partial<PlatformCapabilities> = {}): PlatformCapabilities {
  return {
    fetch_mentions: false,
    fetch_timeline: false,
    get_profile: false,
    publish_post: false,
    publish_reply: false,
    ...overrides
  };
}
