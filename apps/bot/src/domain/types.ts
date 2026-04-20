export type InteractionDirection = "inbound" | "outbound";
export type InteractionDecision = "respond" | "ignore" | "defer";
export type Platform = "farcaster" | "twitter" | "twitch";
export type TriggerType = "mention" | "reply_to_bot" | "thread_followup";
export type ReplyRoute = "direct" | "with_tools";
export type CandleInterval = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";
export type MemorySourceKind = "reply" | "autocast" | "system";
export type PromptSection = "SOUL" | "BRAIN" | "IMPERATIVE";

export type InteractionType =
  | "mention"
  | "reply"
  | "autopost"
  | "manual"
  | "system";

export interface UserProfile {
  fid: number;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  profileSummary: string | null;
  pfpUrl: string | null;
  followerCount: number | null;
  followingCount: number | null;
  profileRawJson: string | null;
}

export interface UserRecord {
  userId: string;
  platform: Platform;
  platformUserId: string;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  profileSummary: string | null;
  pfpUrl: string | null;
  followerCount: number | null;
  followingCount: number | null;
  profileRawJson: string | null;
  lastBotReplyAt: string | null;
  lastBotReplyMessageId: string | null;
  lastBotReplyParentMessageId: string | null;
  lastBotReplyInteractionId: number | null;
}

export interface MentionEvent {
  castHash: string;
  text: string;
  postedAt: string;
  parentCastHash: string | null;
  threadRootHash: string | null;
  author: UserProfile;
}

export interface TimelineCast {
  castHash: string;
  fid: number | null;
  authorUsername: string | null;
  text: string;
  postedAt: string;
  metadataJson: string | null;
}

export interface MarketQuote {
  symbol: string;
  priceUsd: number;
  change1hPct: number | null;
  change24hPct: number | null;
  volume24h: number | null;
  marketCap: number | null;
  source: string;
  rawJson: string | null;
  fetchedAt: string;
}

export interface MarketCandle {
  source: string;
  symbol: string;
  interval: CandleInterval;
  openTime: string;
  closeTime: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  quoteVolume: number | null;
  tradeCount: number | null;
  rawJson: string | null;
}

export interface NewsItem {
  source: string;
  externalId: string;
  title: string;
  url: string;
  summary: string | null;
  categories: string | null;
  publishedAt: string;
  rawJson: string | null;
}

export interface LongTermMemory {
  id: number;
  memoryKey: string;
  sourceKind: MemorySourceKind;
  summary: string;
  keywords: string[];
  importance: number;
  userId: string | null;
  interactionId: number | null;
  metadataJson: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InteractionRecord {
  id: number;
  direction: InteractionDirection;
  interactionType: InteractionType;
  triggerType: TriggerType | null;
  platform: Platform;
  userId: string | null;
  platformUserId: string | null;
  messageId: string | null;
  parentMessageId: string | null;
  conversationId: string | null;
  usernameAtEvent: string | null;
  userMetricsJson: string | null;
  text: string;
  decision: InteractionDecision | null;
  decisionReason: string | null;
  metadataJson: string | null;
  createdAt: string;
}

export type JobType =
  | "ingest_mentions"
  | "ingest_timeline"
  | "ingest_market"
  | "ingest_news"
  | "synthesize_context"
  | "decide_replies"
  | "post_reply"
  | "post_autocast";

export interface JobPayloadPostReply {
  interactionId: number;
}

export interface JobRecord {
  id: number;
  jobType: JobType;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  runAt: string;
  attemptCount: number;
  maxAttempts: number;
  payloadJson: string | null;
  lastError: string | null;
  lockedAt: string | null;
  lockedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DecisionResult {
  decision: InteractionDecision;
  reason: string;
  route?: ReplyRoute;
}

export interface PromptContext {
  userSummary: string;
  recentUserMessages: string[];
  timelineSummary: string;
  marketSummary: string;
  newsSummary: string;
  longTermMemorySummary: string;
}
