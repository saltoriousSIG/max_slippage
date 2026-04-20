import { z } from "zod";

const CandleIntervalSchema = z.enum(["1m", "5m", "15m", "1h", "4h", "1d"]);

const EnvSchema = z.object({
  BOT_DB_PATH: z.string().default("./data/maxslip.db"),
  BOT_WORKER_ID: z.string().default(`bot-worker-${process.pid}`),
  BOT_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(2000),
  BOT_JOB_BATCH_SIZE: z.coerce.number().int().positive().default(10),
  BOT_MENTION_INTERVAL_MS: z.coerce.number().int().positive().default(45_000),
  BOT_TIMELINE_INTERVAL_MS: z.coerce.number().int().positive().default(180_000),
  BOT_MARKET_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
  BOT_NEWS_INTERVAL_MS: z.coerce.number().int().positive().default(180_000),
  BOT_CONTEXT_SUMMARY_INTERVAL_MS: z.coerce.number().int().positive().default(120_000),
  BOT_DECISION_INTERVAL_MS: z.coerce.number().int().positive().default(30_000),
  BOT_WEBHOOK_HOST: z.string().default("0.0.0.0"),
  BOT_WEBHOOK_PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  BOT_WEBHOOK_NEYNAR_PATH: z.string().default("/webhooks/neynar"),
  NEYNAR_WEBHOOK_SECRET: z.string().min(1),
  BOT_REPLY_DELAY_MIN_MS: z.coerce.number().int().positive().default(120_000),
  BOT_REPLY_DELAY_MAX_MS: z.coerce.number().int().positive().default(300_000),
  BOT_AUTOCAST_MIN_MS: z.coerce.number().int().positive().default(14_400_000),
  BOT_AUTOCAST_MAX_MS: z.coerce.number().int().positive().default(21_600_000),
  BOT_REPLY_PROBABILITY: z.coerce.number().min(0).max(1).default(0.45),
  BOT_MARKET_SYMBOLS: z.string().default("BTC,ETH,SOL"),
  BOT_MARKET_CANDLE_INTERVAL: CandleIntervalSchema.default("1h"),
  BOT_MARKET_BACKFILL_DAYS: z.coerce.number().int().min(1).max(3650).default(730),
  BOT_NEWS_FETCH_LIMIT: z.coerce.number().int().min(1).max(200).default(50),
  BOT_FARCASTER_FID: z.coerce.number().int().positive(),
  NEYNAR_API_KEY: z.string().min(1),
  SIGNER_UUID: z.string().uuid(),
  NEYNAR_BASE_URL: z.string().url().default("https://api.neynar.com")
});

export interface AppConfig {
  dbPath: string;
  workerId: string;
  pollIntervalMs: number;
  jobBatchSize: number;
  mentionIntervalMs: number;
  timelineIntervalMs: number;
  marketIntervalMs: number;
  newsIntervalMs: number;
  contextSummaryIntervalMs: number;
  decisionIntervalMs: number;
  webhookHost: string;
  webhookPort: number;
  webhookNeynarPath: string;
  neynarWebhookSecret: string;
  replyDelayMinMs: number;
  replyDelayMaxMs: number;
  autocastMinMs: number;
  autocastMaxMs: number;
  replyProbability: number;
  marketSymbols: string[];
  marketCandleInterval: z.infer<typeof CandleIntervalSchema>;
  marketBackfillDays: number;
  newsFetchLimit: number;
  farcasterFid: number;
  neynarApiKey: string;
  signerUuid: string;
  neynarBaseUrl: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);

  if (parsed.BOT_REPLY_DELAY_MIN_MS > parsed.BOT_REPLY_DELAY_MAX_MS) {
    throw new Error("BOT_REPLY_DELAY_MIN_MS cannot exceed BOT_REPLY_DELAY_MAX_MS");
  }

  if (parsed.BOT_AUTOCAST_MIN_MS > parsed.BOT_AUTOCAST_MAX_MS) {
    throw new Error("BOT_AUTOCAST_MIN_MS cannot exceed BOT_AUTOCAST_MAX_MS");
  }

  const marketSymbols = parsed.BOT_MARKET_SYMBOLS.split(",")
    .map((value) => value.trim().toUpperCase())
    .filter((value) => value.length > 0);

  if (marketSymbols.length === 0) {
    throw new Error("BOT_MARKET_SYMBOLS must include at least one symbol");
  }

  return {
    dbPath: parsed.BOT_DB_PATH,
    workerId: parsed.BOT_WORKER_ID,
    pollIntervalMs: parsed.BOT_POLL_INTERVAL_MS,
    jobBatchSize: parsed.BOT_JOB_BATCH_SIZE,
    mentionIntervalMs: parsed.BOT_MENTION_INTERVAL_MS,
    timelineIntervalMs: parsed.BOT_TIMELINE_INTERVAL_MS,
    marketIntervalMs: parsed.BOT_MARKET_INTERVAL_MS,
    newsIntervalMs: parsed.BOT_NEWS_INTERVAL_MS,
    contextSummaryIntervalMs: parsed.BOT_CONTEXT_SUMMARY_INTERVAL_MS,
    decisionIntervalMs: parsed.BOT_DECISION_INTERVAL_MS,
    webhookHost: parsed.BOT_WEBHOOK_HOST,
    webhookPort: parsed.BOT_WEBHOOK_PORT,
    webhookNeynarPath: parsed.BOT_WEBHOOK_NEYNAR_PATH,
    neynarWebhookSecret: parsed.NEYNAR_WEBHOOK_SECRET,
    replyDelayMinMs: parsed.BOT_REPLY_DELAY_MIN_MS,
    replyDelayMaxMs: parsed.BOT_REPLY_DELAY_MAX_MS,
    autocastMinMs: parsed.BOT_AUTOCAST_MIN_MS,
    autocastMaxMs: parsed.BOT_AUTOCAST_MAX_MS,
    replyProbability: parsed.BOT_REPLY_PROBABILITY,
    marketSymbols,
    marketCandleInterval: parsed.BOT_MARKET_CANDLE_INTERVAL,
    marketBackfillDays: parsed.BOT_MARKET_BACKFILL_DAYS,
    newsFetchLimit: parsed.BOT_NEWS_FETCH_LIMIT,
    farcasterFid: parsed.BOT_FARCASTER_FID,
    neynarApiKey: parsed.NEYNAR_API_KEY,
    signerUuid: parsed.SIGNER_UUID,
    neynarBaseUrl: parsed.NEYNAR_BASE_URL
  };
}
