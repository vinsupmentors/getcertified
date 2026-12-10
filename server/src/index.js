require('dotenv').config();
const express = require('express');
const cors = require('cors');

const db = require('./db');
const runSeed = require('./seed');
const authRoutes = require('./routes/auth');
const studentRoutes = require('./routes/student');
const adminRoutes = require('./routes/admin');
const pairingRoutes = require('./routes/pairing');

async function main() {
  // Schema creation/migrations run async now (libsql client) — wait for them
  // before touching the database.
  await db.ready;

  // On a host with no persistent disk (e.g. Render's free plan), the database
  // is wiped on every redeploy/restart. Rather than require shell access to
  // re-seed it by hand each time, auto-seed on boot whenever the database has
  // no admin accounts yet — which is true both for a brand-new database and
  // for one that just got wiped. Harmless on a persistent (or remote Turso)
  // database too: once seeded, this check finds admins already exist and
  // does nothing.
  const hasAdmins = await db.prepare('SELECT 1 FROM admins LIMIT 1').get();
  if (!hasAdmins) {
    console.log('No admin accounts found — running seed...');
    await runSeed();
  }

  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes);
  app.use('/api/student', studentRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/pairing', pairingRoutes);

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => console.log(`GetCertified API listening on http://localhost:${PORT}`));
}

main().catch(err => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
