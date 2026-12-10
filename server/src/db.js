// Uses Node's built-in sqlite module instead of better-sqlite3 — same
// prepare/run/get/all API, but no native addon to compile, so `npm install`
// never needs node-gyp or Visual Studio build tools on Windows.
const { DatabaseSync } = require('node:sqlite');
const { DB_PATH } = require('./paths');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS domains (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain_id INTEGER NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  UNIQUE(domain_id, slug)
);

CREATE TABLE IF NOT EXISTS question_sets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  set_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'empty', -- empty | draft | published
  question_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  uploaded_by TEXT,
  UNIQUE(subject_id, set_no)
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  set_id INTEGER NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  question TEXT NOT NULL,
  option_a TEXT NOT NULL,
  option_b TEXT NOT NULL,
  option_c TEXT NOT NULL,
  option_d TEXT NOT NULL,
  correct_option TEXT NOT NULL, -- 'A'|'B'|'C'|'D'
  explanation TEXT,
  difficulty TEXT NOT NULL DEFAULT 'medium' -- easy | medium | hard
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  roll_number TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  domain_id INTEGER NOT NULL REFERENCES domains(id),
  batch TEXT,
  email TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'locked', -- locked | unlocked | passed | failed
  score INTEGER NOT NULL DEFAULT 0,
  percentage INTEGER NOT NULL DEFAULT 0,
  practical_status TEXT NOT NULL DEFAULT 'locked', -- locked | unlocked | completed
  assigned_set_id INTEGER REFERENCES question_sets(id),
  assigned_set_history TEXT NOT NULL DEFAULT '[]', -- JSON array of previously assigned set ids
  UNIQUE(user_id, subject_id)
);

CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  set_id INTEGER NOT NULL REFERENCES question_sets(id),
  started_at TEXT NOT NULL,
  remaining_seconds INTEGER NOT NULL,
  answers TEXT NOT NULL DEFAULT '{}', -- JSON map idx -> 'A'..'D'
  submitted_at TEXT,
  score INTEGER,
  percentage INTEGER,
  status TEXT, -- in_progress | submitted
  recording_path TEXT -- filename of uploaded screen recording, if any
);

CREATE TABLE IF NOT EXISTS violations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id),
  event_type TEXT NOT NULL,
  description TEXT,
  severity INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'super_admin' -- super_admin | questions_editor
);

-- Secondary-device pairing: a student scans a QR code with their phone
-- (pointing at /pair/:token on the frontend) so the phone can periodically
-- upload a side-angle snapshot for admin review during an attempt.
CREATE TABLE IF NOT EXISTS device_pairings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | connected | ended
  snapshot_count INTEGER NOT NULL DEFAULT 0,
  last_snapshot_at TEXT,
  created_at TEXT NOT NULL
);
`);

// --- Lightweight migrations for columns added after the first release ---
// (CREATE TABLE IF NOT EXISTS won't add columns to an already-existing table,
// so existing data.sqlite files from before this update need these patched in.)
function columnExists(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column);
}
function addColumnIfMissing(table, columnDef) {
  const column = columnDef.trim().split(/\s+/)[0];
  if (!columnExists(table, column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
  }
}
addColumnIfMissing('questions', "difficulty TEXT NOT NULL DEFAULT 'medium'");
addColumnIfMissing('users', 'batch TEXT');
addColumnIfMissing('users', 'email TEXT');
addColumnIfMissing('progress', "assigned_set_history TEXT NOT NULL DEFAULT '[]'");
addColumnIfMissing('attempts', 'recording_path TEXT');
addColumnIfMissing('violations', 'severity INTEGER NOT NULL DEFAULT 1');
addColumnIfMissing('admins', "role TEXT NOT NULL DEFAULT 'super_admin'");

module.exports = db;
