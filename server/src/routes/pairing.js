// Public (unauthenticated) routes for the secondary-device pairing flow.
// The phone that scans the QR code never logs in — possession of the
// unguessable pairing token is what authorizes it to post a snapshot for a
// specific attempt. Tokens are single-purpose and scoped to one attempt.
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const db = require('../db');
const { PAIRING_DIR: SNAPSHOTS_DIR } = require('../paths');

const router = express.Router();

fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const snapshotUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const dir = path.join(SNAPSHOTS_DIR, String(req.pairing.attempt_id));
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (req, file, cb) => cb(null, `${Date.now()}.jpg`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB per snapshot is generous for a compressed JPEG
});

async function loadPairing(req, res, next) {
  const pairing = await db.prepare('SELECT * FROM device_pairings WHERE token=?').get(req.params.token);
  if (!pairing) return res.status(404).json({ error: 'Invalid or expired pairing link.' });
  req.pairing = pairing;
  next();
}

router.get('/:token', loadPairing, async (req, res) => {
  const attempt = await db.prepare('SELECT * FROM attempts WHERE id=?').get(req.pairing.attempt_id);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' });
  const subject = await db.prepare('SELECT name FROM subjects WHERE id=?').get(attempt.subject_id);
  res.json({
    subjectName: subject?.name || 'Assessment',
    active: attempt.status === 'in_progress',
    status: req.pairing.status,
  });
});

router.post('/:token/snapshot', loadPairing, snapshotUpload.single('photo'), async (req, res) => {
  const attempt = await db.prepare('SELECT * FROM attempts WHERE id=?').get(req.pairing.attempt_id);
  if (!attempt || attempt.status !== 'in_progress') {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(410).json({ error: 'This exam session has ended.' });
  }
  if (!req.file) return res.status(400).json({ error: 'No photo received.' });
  await db.prepare(`UPDATE device_pairings SET status='connected', snapshot_count=snapshot_count+1, last_snapshot_at=? WHERE id=?`)
    .run(new Date().toISOString(), req.pairing.id);
  res.json({ ok: true });
});

module.exports = router;
