CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  picture_url TEXT NOT NULL DEFAULT '',
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS boards (
  bed_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT NOT NULL,
  bed_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved',
  nickname TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, bed_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vitals_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bed_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  hr_avg REAL,
  hr_min REAL,
  hr_max REAL,
  br_avg REAL,
  br_min REAL,
  br_max REAL,
  temp_avg REAL,
  temp_min REAL,
  temp_max REAL,
  presence_ratio REAL NOT NULL DEFAULT 1.0,
  is_alert INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_vitals_bed_time ON vitals_history(bed_id, recorded_at);

CREATE TABLE IF NOT EXISTS alert_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bed_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  resolved_at TEXT,
  trigger_reason TEXT NOT NULL,
  peak_hr REAL,
  peak_br REAL,
  peak_temp REAL,
  line_sent INTEGER NOT NULL DEFAULT 0,
  snapshot_data TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_alerts_bed_time ON alert_events(bed_id, started_at);
