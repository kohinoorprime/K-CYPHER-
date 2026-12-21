-- K-CYPHER D1 schema foundation
-- Apply only after creating a Cloudflare D1 database.
-- User identity is a Firebase Auth UID; never store passwords here.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  firebase_uid TEXT PRIMARY KEY,
  email TEXT,
  display_name TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS watchlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  firebase_uid TEXT NOT NULL,
  symbol TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE(firebase_uid, symbol),
  FOREIGN KEY(firebase_uid) REFERENCES users(firebase_uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_watchlist_user_order
  ON watchlist(firebase_uid, sort_order);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  firebase_uid TEXT NOT NULL,
  symbol TEXT NOT NULL,
  condition TEXT NOT NULL CHECK (condition IN ('above', 'below')),
  target_price REAL NOT NULL CHECK (target_price > 0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY(firebase_uid) REFERENCES users(firebase_uid) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_alerts_user_enabled
  ON alerts(firebase_uid, enabled);

CREATE TABLE IF NOT EXISTS user_settings (
  firebase_uid TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL DEFAULT '{}'
    CHECK (json_valid(settings_json)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  FOREIGN KEY(firebase_uid) REFERENCES users(firebase_uid) ON DELETE CASCADE
);
