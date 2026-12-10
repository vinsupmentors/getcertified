const path = require('path');

// On a host with a persistent disk mounted somewhere else (e.g. Render's
// "disk" feature), set DATA_DIR to that mount path so the database and
// uploaded files (recordings, proctoring snapshots) survive redeploys.
// Defaults to the server folder itself, which is fine for local dev.
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..');

const DB_PATH = path.join(DATA_DIR, 'data.sqlite');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const RECORDINGS_DIR = path.join(UPLOADS_DIR, 'recordings');
const PAIRING_DIR = path.join(UPLOADS_DIR, 'pairing');

module.exports = { DATA_DIR, DB_PATH, UPLOADS_DIR, RECORDINGS_DIR, PAIRING_DIR };
