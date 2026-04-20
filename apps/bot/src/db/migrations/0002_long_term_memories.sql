BEGIN;

CREATE TABLE IF NOT EXISTS long_term_memories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  memory_key TEXT NOT NULL UNIQUE,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('reply', 'autocast', 'system')),
  summary TEXT NOT NULL,
  keywords TEXT,
  importance INTEGER NOT NULL DEFAULT 50,
  user_id TEXT,
  interaction_id INTEGER,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_long_term_memories_created_at
  ON long_term_memories(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_long_term_memories_importance_created_at
  ON long_term_memories(importance DESC, created_at DESC);

COMMIT;
