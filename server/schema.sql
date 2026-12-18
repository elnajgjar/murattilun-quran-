CREATE TABLE IF NOT EXISTS presets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, author_name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  width INTEGER NOT NULL, height INTEGER NOT NULL, orientation TEXT NOT NULL,
  download_count INTEGER NOT NULL DEFAULT 0, like_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS preset_tags (preset_id TEXT NOT NULL, tag TEXT NOT NULL, PRIMARY KEY (preset_id, tag));
CREATE TABLE IF NOT EXISTS preset_likes (preset_id TEXT NOT NULL, device_id TEXT NOT NULL, PRIMARY KEY (preset_id, device_id));
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_presets_created ON presets (created_at DESC);
