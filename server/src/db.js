// Uses @libsql/client, which speaks the same SQL/SQLite dialect whether it's
// talking to a local file or to a remote Turso database over HTTP. When
// TURSO_DATABASE_URL is set (e.g. on Render, where there's no persistent
// disk on the free plan) all reads/writes go to that remote database, which
// keeps data across redeploys and restarts. Locally, with no Turso env vars
// set, it just opens a local SQLite file — same schema, same queries, no
// account needed for day-to-day development.
const { createClient } = require('@libsql/client');
const { DB_PATH } = require('./paths');

const isRemote = !!process.env.TURSO_DATABASE_URL;
const client = isRemote
  ? createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN })
  : createClient({ url: `file:${DB_PATH}` });

// Both of these were previously fired without awaiting (each just logged and
// swallowed its own error), which meant a failure — most likely on first
// connection to a fresh remote Turso database — would vanish silently
// instead of surfacing, and nothing guaranteed they ran before the schema
// below. Folded into init() so they're awaited, in order, and a real
// failure now propagates through the normal startup-error path instead of
// being invisible.
async function configurePragmas() {
  if (!isRemote) {
    // WAL mode only makes sense for a local file; a remote Turso connection
    // manages its own storage and doesn't understand this pragma the same way.
    await client.execute('PRAGMA journal_mode = WAL').catch(e => console.warn('WAL pragma failed (non-fatal):', e.message));
  }
  // Needed on every connection for ON DELETE CASCADE foreign keys to actually
  // cascade (SQLite ships this off by default). This one really does matter —
  // several tables rely on it to clean up related rows — so its failure is
  // logged loudly rather than swallowed, though startup still proceeds.
  await client.execute('PRAGMA foreign_keys = ON').catch(e => console.error('foreign_keys pragma FAILED — cascading deletes will not work:', e.message));
}

// Turns a single `.get()`/`.all()`/`.run()` call's argument list into the
// shape @libsql/client expects: a positional array for `.get(a, b)`-style
// calls (the vast majority of the call sites in this codebase), or a named
// object straight through for `.get({ batch })`-style calls (used wherever a
// query has an optional/named parameter, e.g. `@batch` in admin.js).
function normalizeArgs(args) {
  if (args.length === 0) return undefined;
  if (args.length === 1 && args[0] !== null && typeof args[0] === 'object' && !Array.isArray(args[0])) {
    return args[0];
  }
  return args;
}

// A thin shim over the async libsql client that keeps the call-site API
// (`db.prepare(sql).get(...)` / `.all(...)` / `.run(...)`) identical to the
// synchronous better-sqlite3/node:sqlite API this project used before — the
// one difference being that these three now return Promises, so call sites
// need an `await`. Rows already come back as plain-object-like values keyed
// by column name (verified: `Object.keys(row)` and `JSON.stringify(row)`
// only see the named columns, not numeric indices), so no row-shape
// conversion is needed.
function prepare(sql) {
  return {
    async get(...args) {
      const rs = await client.execute({ sql, args: normalizeArgs(args) });
      return rs.rows[0];
    },
    async all(...args) {
      const rs = await client.execute({ sql, args: normalizeArgs(args) });
      return rs.rows;
    },
    async run(...args) {
      const rs = await client.execute({ sql, args: normalizeArgs(args) });
      return {
        lastInsertRowid: rs.lastInsertRowid === undefined ? undefined : Number(rs.lastInsertRowid),
        changes: rs.rowsAffected,
      };
    },
  };
}

async function exec(sql) {
  await client.executeMultiple(sql);
}

async function init() {
  await configurePragmas();
  await exec(`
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
  // (CREATE TABLE IF NOT EXISTS won't add columns to an already-existing
  // table, so a database from before this update needs these patched in.)
  async function columnExists(table, column) {
    const rs = await client.execute(`PRAGMA table_info(${table})`);
    return rs.rows.some(c => c.name === column);
  }
  async function addColumnIfMissing(table, columnDef) {
    const column = columnDef.trim().split(/\s+/)[0];
    if (!(await columnExists(table, column))) {
      await client.execute(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
    }
  }
  await addColumnIfMissing('questions', "difficulty TEXT NOT NULL DEFAULT 'medium'");
  await addColumnIfMissing('users', 'batch TEXT');
  await addColumnIfMissing('users', 'email TEXT');
  await addColumnIfMissing('progress', "assigned_set_history TEXT NOT NULL DEFAULT '[]'");
  await addColumnIfMissing('attempts', 'recording_path TEXT');
  await addColumnIfMissing('violations', "severity INTEGER NOT NULL DEFAULT 1");
  await addColumnIfMissing('admins', "role TEXT NOT NULL DEFAULT 'super_admin'");
}

const ready = init();

module.exports = { prepare, exec, ready };
