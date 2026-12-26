-- Visitor analytics and per-profile visibility settings for YourSpace.
-- Stores no IP addresses or personally identifiable visitor information.

CREATE TABLE IF NOT EXISTS profile_settings (
  username TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  is_public INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1)),
  show_visitor_counter INTEGER NOT NULL DEFAULT 1 CHECK (show_visitor_counter IN (0, 1)),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS visitor_stats (
  username TEXT PRIMARY KEY,
  total_visits INTEGER NOT NULL DEFAULT 0,
  unique_visitors INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS visitor_daily (
  username TEXT NOT NULL,
  day TEXT NOT NULL,
  visits INTEGER NOT NULL DEFAULT 0,
  unique_visitors INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (username, day)
);

CREATE TABLE IF NOT EXISTS visitor_uniques (
  username TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  first_seen_day TEXT NOT NULL,
  last_seen_day TEXT NOT NULL,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (username, visitor_hash)
);

CREATE INDEX IF NOT EXISTS idx_visitor_daily_username_day
  ON visitor_daily (username, day DESC);

CREATE INDEX IF NOT EXISTS idx_visitor_uniques_last_seen
  ON visitor_uniques (username, last_seen_day);
