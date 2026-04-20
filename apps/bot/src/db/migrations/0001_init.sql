BEGIN;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  platform_user_id TEXT NOT NULL,
  username TEXT,
  display_name TEXT,
  bio TEXT,
  profile_summary TEXT,
  pfp_url TEXT,
  follower_count INTEGER,
  following_count INTEGER,
  profile_raw_json TEXT,
  engagement_score REAL NOT NULL DEFAULT 0,
  reply_rate REAL NOT NULL DEFAULT 0,
  last_bot_reply_at TEXT,
  last_bot_reply_message_id TEXT,
  last_bot_reply_parent_message_id TEXT,
  last_bot_reply_interaction_id INTEGER,
  ignore_until TEXT,
  memory_summary TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_platform_account ON users(platform, platform_user_id);
CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users(last_seen_at DESC);

CREATE TABLE IF NOT EXISTS interactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  interaction_type TEXT NOT NULL,
  trigger_type TEXT CHECK (trigger_type IN ('mention', 'reply_to_bot', 'thread_followup')),
  platform TEXT NOT NULL,
  user_id TEXT,
  platform_user_id TEXT,
  message_id TEXT,
  parent_message_id TEXT,
  conversation_id TEXT,
  username_at_event TEXT,
  user_metrics_json TEXT,
  text TEXT NOT NULL,
  decision TEXT CHECK (decision IN ('respond', 'ignore', 'defer')),
  decision_reason TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_interactions_platform_message
  ON interactions(platform, message_id)
  WHERE message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_interactions_platform_user_created
  ON interactions(platform, platform_user_id, created_at DESC)
  WHERE platform_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_interactions_user_id_created_at
  ON interactions(user_id, created_at DESC)
  WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_interactions_decision_created_at
  ON interactions(decision, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_interactions_direction_trigger_created
  ON interactions(direction, trigger_type, created_at DESC);

CREATE TABLE IF NOT EXISTS market_candles (
  source TEXT NOT NULL,
  symbol TEXT NOT NULL,
  interval TEXT NOT NULL,
  open_time TEXT NOT NULL,
  close_time TEXT NOT NULL,
  open REAL NOT NULL,
  high REAL NOT NULL,
  low REAL NOT NULL,
  close REAL NOT NULL,
  volume REAL,
  quote_volume REAL,
  trade_count INTEGER,
  raw_json TEXT,
  ingested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (source, symbol, interval, open_time)
);

CREATE INDEX IF NOT EXISTS idx_market_candles_symbol_interval_open
  ON market_candles(symbol, interval, open_time DESC);

CREATE TABLE IF NOT EXISTS news_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  summary TEXT,
  categories TEXT,
  published_at TEXT NOT NULL,
  raw_json TEXT,
  ingested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(source, external_id)
);

CREATE INDEX IF NOT EXISTS idx_news_items_published_at ON news_items(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_items_source_published_at ON news_items(source, published_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS ux_news_items_source_url ON news_items(source, url);

CREATE TABLE IF NOT EXISTS api_cache (
  cache_key TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  fetched_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_api_cache_expires_at ON api_cache(expires_at);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
  run_at TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  payload_json TEXT,
  last_error TEXT,
  locked_at TEXT,
  locked_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_jobs_status_run_at ON jobs(status, run_at);
CREATE INDEX IF NOT EXISTS idx_jobs_job_type_status ON jobs(job_type, status);

CREATE TABLE IF NOT EXISTS bot_state (
  state_key TEXT PRIMARY KEY,
  state_value TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS outbox_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  action_kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed', 'cancelled')),
  attempt_count INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT,
  response_json TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_outbox_actions_status ON outbox_actions(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_outbox_actions_platform_kind ON outbox_actions(platform, action_kind);
CREATE UNIQUE INDEX IF NOT EXISTS ux_outbox_actions_idem
  ON outbox_actions(platform, action_kind, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

COMMIT;
