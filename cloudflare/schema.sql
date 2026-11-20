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

CREATE TABLE IF NOT EXISTS bed_configs (
  bed_id TEXT PRIMARY KEY,
  hr_min REAL NOT NULL DEFAULT 45,
  hr_max REAL NOT NULL DEFAULT 120,
  temp_min REAL NOT NULL DEFAULT 28.0,
  temp_max REAL NOT NULL DEFAULT 38.5,
  breath_min REAL NOT NULL DEFAULT 8,
  breath_max REAL NOT NULL DEFAULT 28,
  verify_count INTEGER NOT NULL DEFAULT 5,
  verify_sec INTEGER NOT NULL DEFAULT 10,
  line_repeat_sec INTEGER NOT NULL DEFAULT 60,
  hr_offset REAL NOT NULL DEFAULT 0.0,
  temp_offset REAL NOT NULL DEFAULT 0.0,
  breath_offset REAL NOT NULL DEFAULT 0.0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bed_live (
  bed_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'offline',
  vitals TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  sender_id TEXT NOT NULL DEFAULT '',
  is_abnormal INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bed_fsm (
  bed_id TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'NORMAL',
  abnormal_count INTEGER NOT NULL DEFAULT 0,
  entered_ms INTEGER NOT NULL DEFAULT 0,
  last_line_ms INTEGER NOT NULL DEFAULT 0,
  line_n INTEGER NOT NULL DEFAULT 0,
  last_reasons TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL DEFAULT 0
);
