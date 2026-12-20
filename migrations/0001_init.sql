CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('reading','listening','quiz','exam')),
  title TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'A1',
  topic TEXT NOT NULL DEFAULT '',
  saved_at TEXT NOT NULL,
  result TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'admin'
);
CREATE INDEX IF NOT EXISTS idx_decks_saved_at ON decks(saved_at DESC);
CREATE INDEX IF NOT EXISTS idx_decks_kind_level ON decks(kind, level);
