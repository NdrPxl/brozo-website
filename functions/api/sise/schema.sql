-- SISE games D1 schema (binding SISE_DB). The functions run this automatically (IF NOT EXISTS) on first use;
-- it can also be applied by hand: npx wrangler d1 execute sise --remote --file functions/api/sise/schema.sql
-- Statements are split on semicolons, so keep them out of comments and strings.

CREATE TABLE IF NOT EXISTS challenge_rounds (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  starts_at INTEGER,
  ends_at INTEGER,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS challenge_rounds_ends ON challenge_rounds (ends_at);

CREATE TABLE IF NOT EXISTS fantasy_rounds (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  opens_at INTEGER,
  locks_at INTEGER,
  closes_at INTEGER,
  data TEXT NOT NULL,
  prices TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS fantasy_entries (
  round_id TEXT NOT NULL,
  address TEXT NOT NULL,
  tokens TEXT NOT NULL,
  captain INTEGER NOT NULL,
  message TEXT,
  signature TEXT,
  score REAL,
  slots TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (round_id, address)
);
