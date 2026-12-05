CREATE TABLE IF NOT EXISTS group_settings (
  chat_id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS warning_cooldowns (
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS group_stats (chat_id TEXT NOT NULL,user_id TEXT NOT NULL,messages INTEGER NOT NULL DEFAULT 0,last_message INTEGER NOT NULL,PRIMARY KEY(chat_id,user_id));
CREATE TABLE IF NOT EXISTS spam_events (chat_id TEXT NOT NULL,user_id TEXT NOT NULL,body_hash TEXT,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS spam_events_recent ON spam_events(chat_id,user_id,created_at);
CREATE TABLE IF NOT EXISTS raid_joins (chat_id TEXT NOT NULL,user_id TEXT NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS raid_joins_recent ON raid_joins(chat_id,created_at);
CREATE TABLE IF NOT EXISTS captcha_pending (token TEXT PRIMARY KEY,chat_id TEXT NOT NULL,user_id TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS scheduled_messages (id INTEGER PRIMARY KEY AUTOINCREMENT,chat_id TEXT NOT NULL,text TEXT NOT NULL,send_at INTEGER NOT NULL,created_by TEXT NOT NULL);


CREATE TABLE IF NOT EXISTS wheel_sessions (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  participants_json TEXT NOT NULL DEFAULT '[]',
  equal_points INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'open',
  winner_index INTEGER,
  winner_name TEXT,
  announcement_message_id INTEGER,
  created_at INTEGER NOT NULL,
  spun_at INTEGER
);


-- Group-specific keyword-triggered automatic replies.
CREATE TABLE IF NOT EXISTS auto_responses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id TEXT NOT NULL,
  trigger_word TEXT NOT NULL,
  response_type TEXT NOT NULL,
  response_text TEXT,
  response_file_id TEXT,
  response_caption TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auto_responses_chat ON auto_responses(chat_id,enabled);
CREATE TABLE IF NOT EXISTS auto_response_pending (
  chat_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  trigger_word TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(chat_id,user_id)
);

-- Daily webhook load and AI usage for the Sudo-only dashboard.
CREATE TABLE IF NOT EXISTS worker_usage_daily (
  day TEXT PRIMARY KEY,
  webhook_updates INTEGER NOT NULL DEFAULT 0,
  messages INTEGER NOT NULL DEFAULT 0,
  callbacks INTEGER NOT NULL DEFAULT 0,
  channel_posts INTEGER NOT NULL DEFAULT 0,
  membership_updates INTEGER NOT NULL DEFAULT 0,
  other_updates INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ai_usage_daily (
  day TEXT NOT NULL,
  model TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  retries INTEGER NOT NULL DEFAULT 0,
  frames INTEGER NOT NULL DEFAULT 0,
  input_tokens_est INTEGER NOT NULL DEFAULT 0,
  output_tokens_est INTEGER NOT NULL DEFAULT 0,
  input_tokens_reported INTEGER NOT NULL DEFAULT 0,
  output_tokens_reported INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, model)
);
