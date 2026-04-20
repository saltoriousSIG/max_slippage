import type { JobType } from "../domain/types.js";

export const JOB_TYPES = {
  INGEST_MENTIONS: "ingest_mentions",
  INGEST_TIMELINE: "ingest_timeline",
  INGEST_MARKET: "ingest_market",
  INGEST_NEWS: "ingest_news",
  SYNTHESIZE_CONTEXT: "synthesize_context",
  DECIDE_REPLIES: "decide_replies",
  POST_REPLY: "post_reply",
  POST_AUTOCAST: "post_autocast"
} as const satisfies Record<string, JobType>;
