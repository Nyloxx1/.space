CREATE TABLE IF NOT EXISTS spotify_tokens (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  refresh_token TEXT NOT NULL,
  access_token TEXT,
  access_token_expires_at INTEGER,
  updated_at INTEGER NOT NULL
);
