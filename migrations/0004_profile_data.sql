-- Stores the live YourSpace profile JSON in D1 so edits made in /owner
-- persist across all devices and appear immediately in Discord previews.

CREATE TABLE IF NOT EXISTS profiles (
  username TEXT PRIMARY KEY,
  profile_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_profiles_updated_at
  ON profiles (updated_at DESC);
