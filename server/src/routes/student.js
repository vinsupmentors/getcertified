const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const db = require('../db');
const { requireAuth } = require('../auth');
const { severityFor } = require('../violations');
const { sendPassEmail, sendCertificateEmail } = require('../mailer');
const { RECORDINGS_DIR } = require('../paths');

const router = express.Router();
router.use(requireAuth('student'));

fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
const recordingUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, RECORDINGS_DIR),
    filename: (req, file, cb) => cb(null, `attempt-${req.params.attemptId}-${Date.now()}.webm`),
  }),
  limits: { fileSize: 150 * 1024 * 1024 }, // 150MB cap per recording
});

async function getUser(req) {
  return db.prepare('SELECT * FROM users WHERE id=?').get(req.auth.id);
}

async function subjectList(userId, domainId) {
  const subjects = await db.prepare('SELECT * FROM subjects WHERE domain_id=? ORDER BY order_index').all(domainId);
  const out = [];
  for (const s of subjects) {
    let p = await db.prepare('SELECT * FROM progress WHERE user_id=? AND subject_id=?').get(userId, s.id);
    if (!p) {
      await db.prepare(`INSERT INTO progress (user_id, subject_id, status, practical_status) VALUES (?,?,?,?)`)
        .run(userId, s.id, 'locked', 'locked');
      p = await db.prepare('SELECT * FROM progress WHERE user_id=? AND subject_id=?').get(userId, s.id);
    }
    out.push({
      id: s.id, slug: s.slug, name: s.name,
      status: p.status, score: p.score, percentage: p.percentage,
      practicalStatus: p.practical_status,
    });
  }
  // Self-healing: a student created outside the seed script (admin-created,
  // bulk-uploaded) starts with every subject's progress row defaulted to
  // 'locked' and nothing ever flips the first one to 'unlocked'. If nothing
  // in this domain has ever been unlocked/attempted/completed, unlock the
  // first subject now so the student isn't stuck with an all-locked dashboard.
  if (out.length > 0 && out.every(s => s.status === 'locked')) {
    await db.prepare(`UPDATE progress SET status='unlocked' WHERE user_id=? AND subject_id=?`).run(userId, out[0].id);
    out[0].status = 'unlocked';
  }
  return out;
}

router.get('/me', async (req, res) => {
  const user = await getUser(req);
  const domain = await db.prepare('SELECT * FROM domains WHERE id=?').get(user.domain_id);
  const subjects = await subjectList(user.id, domain.id);
  const courseCompleted = subjects.length > 0 && subjects.every(s => s.status === 'passed' && s.practicalStatus === 'completed');
  res.json({
    user: { id: user.id, name: user.name, rollNumber: user.roll_number },
    domain,
    subjects,
    courseCompleted,
  });
});

router.post('/test/start', async (req, res) => {
  const user = await getUser(req);
  const { subjectId } = req.body || {};
  const subject = await db.prepare('SELECT * FROM subjects WHERE id=? AND domain_id=?').get(subjectId, user.domain_id);
  if (!subject) return res.status(404).json({ error: 'Subject not found' });

  const progress = await db.prepare('SELECT * FROM progress WHERE user_id=? AND subject_id=?').get(user.id, subject.id);
  if (!progress || !['unlocked', 'failed'].includes(progress.status)) {
    return res.status(403).json({ error: 'This subject is not available to start right now.' });
  }

  let attempt = await db.prepare(`SELECT * FROM attempts WHERE user_id=? AND subject_id=? AND status='in_progress' ORDER BY id DESC LIMIT 1`)
    .get(user.id, subject.id);

  // Set rotation: a fresh retake (failed status, no in-progress attempt to resume)
  // gets a different published set than before, when one is available, instead
  // of always reusing the same set_id stored on progress.
  const isFreshRetake = progress.status === 'failed' && !attempt;
  let setId = progress.assigned_set_id;

  if (!setId || isFreshRetake) {
    const published = await db.prepare(`SELECT id FROM question_sets WHERE subject_id=? AND status='published'`).all(subject.id);
    if (published.length === 0) return res.status(409).json({ error: 'No question sets have been published for this subject yet.' });

    const history = JSON.parse(progress.assigned_set_history || '[]');
    const avoid = isFreshRetake && setId ? [...history, setId] : history;
    let pool = published.filter(p => !avoid.includes(p.id));
    if (pool.length === 0) pool = published; // every set has been used before — fall back to reuse
    const pick = pool[Math.floor(Math.random() * pool.length)];

    if (isFreshRetake && setId && setId !== pick.id) {
      await db.prepare('UPDATE progress SET assigned_set_history=? WHERE id=?')
        .run(JSON.stringify([...history, setId]), progress.id);
    }
    setId = pick.id;
    await db.prepare('UPDATE progress SET assigned_set_id=? WHERE id=?').run(setId, progress.id);
  }

  const DURATION = 60 * 60;
  if (!attempt) {
    const info = await db.prepare(`INSERT INTO attempts (user_id, subject_id, set_id, started_at, remaining_seconds, answers, status)
      VALUES (?,?,?,?,?,?,?)`).run(user.id, subject.id, setId, new Date().toISOString(), DURATION, '{}', 'in_progress');
    attempt = await db.prepare('SELECT * FROM attempts WHERE id=?').get(info.lastInsertRowid);
  }

  const questions = await db.prepare('SELECT id, idx, question, option_a, option_b, option_c, option_d FROM questions WHERE set_id=? ORDER BY idx')
    .all(setId);

  res.json({
    subject: { id: subject.id, name: subject.name },
    attemptId: attempt.id,
    setId,
    totalQuestions: questions.length,
    remainingSeconds: attempt.remaining_seconds,
    answers: JSON.parse(attempt.answers),
    questions: questions.map(q => ({
      idx: q.idx, question: q.question,
      options: { A: q.option_a, B: q.option_b, C: q.option_c, D: q.option_d },
    })),
  });
});

router.post('/test/save', async (req, res) => {
  const user = await getUser(req);
  const { subjectId, answers, remainingSeconds } = req.body || {};
  const attempt = await db.prepare(`SELECT * FROM attempts WHERE user_id=? AND subject_id=? AND status='in_progress' ORDER BY id DESC LIMIT 1`)
    .get(user.id, subjectId);
  if (!attempt) return res.status(404).json({ error: 'No active attempt to save' });
  await db.prepare('UPDATE attempts SET answers=?, remaining_seconds=? WHERE id=?')
    .run(JSON.stringify(answers || {}), remainingSeconds ?? attempt.remaining_seconds, attempt.id);
  res.json({ ok: true });
});

async function gradeAndSubmit(user, subjectId, answers) {
  const attempt = await db.prepare(`SELECT * FROM attempts WHERE user_id=? AND subject_id=? AND status='in_progress' ORDER BY id DESC LIMIT 1`)
    .get(user.id, subjectId);
  if (!attempt) return { error: 'No active attempt to submit', code: 404 };

  const questions = await db.prepare('SELECT * FROM questions WHERE set_id=? ORDER BY idx').all(attempt.set_id);
  const finalAnswers = answers || JSON.parse(attempt.answers);
  let correctCount = 0;
  const evaluation = questions.map(q => {
    const given = finalAnswers[q.idx] || null;
    const isCorrect = given === q.correct_option;
    if (isCorrect) correctCount++;
    const optText = (opt) => opt ? q[`option_${opt.toLowerCase()}`] : null;
    return {
      idx: q.idx, question: q.question,
      yourAnswer: optText(given), correctAnswer: optText(q.correct_option),
      isCorrect, explanation: q.explanation,
    };
  });
  const total = questions.length;
  const answeredCount = Object.keys(finalAnswers).filter(k => finalAnswers[k]).length;
  const wrongCount = answeredCount - correctCount;
  const unansweredCount = total - answeredCount;
  const percentage = total ? Math.round((correctCount / total) * 100) : 0;
  const isPass = percentage >= 75;
  const status = isPass ? 'passed' : 'failed';

  await db.prepare(`UPDATE attempts SET answers=?, submitted_at=?, score=?, percentage=?, status='submitted' WHERE id=?`)
    .run(JSON.stringify(finalAnswers), new Date().toISOString(), correctCount, percentage, attempt.id);
  await db.prepare(`UPDATE device_pairings SET status='ended' WHERE attempt_id=?`).run(attempt.id);

  const progress = await db.prepare('SELECT * FROM progress WHERE user_id=? AND subject_id=?').get(user.id, subjectId);
  await db.prepare(`UPDATE progress SET status=?, score=?, percentage=?, practical_status=CASE WHEN ?=1 AND practical_status='locked' THEN 'unlocked' ELSE practical_status END WHERE id=?`)
    .run(status, correctCount, percentage, isPass ? 1 : 0, progress.id);

  if (isPass) {
    const subject = await db.prepare('SELECT * FROM subjects WHERE id=?').get(subjectId);
    sendPassEmail(user, subject.name, percentage).catch(() => {});
  }

  return {
    subjectId, attemptId: attempt.id, correct: correctCount, wrong: wrongCount, unanswered: unansweredCount,
    total, percentage, status, evaluation,
  };
}

router.post('/test/submit', async (req, res) => {
  const user = await getUser(req);
  const { subjectId, answers } = req.body || {};
  const result = await gradeAndSubmit(user, subjectId, answers);
  if (result.error) return res.status(result.code).json({ error: result.error });
  res.json(result);
});

// Screen-recording upload for a finished attempt (optional — the client only
// calls this when it actually captured one). multipart/form-data, field "file".
router.post('/attempts/:attemptId/recording', recordingUpload.single('file'), async (req, res) => {
  const user = await getUser(req);
  const attempt = await db.prepare('SELECT * FROM attempts WHERE id=? AND user_id=?').get(req.params.attemptId, user.id);
  if (!attempt) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(404).json({ error: 'Attempt not found' });
  }
  if (!req.file) return res.status(400).json({ error: 'No recording file received' });
  await db.prepare('UPDATE attempts SET recording_path=? WHERE id=?').run(req.file.filename, attempt.id);
  res.json({ ok: true });
});

// Secondary-device pairing: the student's own screen requests a pairing
// token+QR for the current attempt; their phone scans it and uploads
// periodic snapshots to the public /api/pairing routes using that token.
router.post('/attempts/:attemptId/pairing', async (req, res) => {
  const user = await getUser(req);
  const attempt = await db.prepare('SELECT * FROM attempts WHERE id=? AND user_id=?').get(req.params.attemptId, user.id);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found' });

  let pairing = await db.prepare(`SELECT * FROM device_pairings WHERE attempt_id=? ORDER BY id DESC LIMIT 1`).get(attempt.id);
  if (!pairing || pairing.status === 'ended') {
    const token = crypto.randomBytes(16).toString('hex');
    const info = await db.prepare('INSERT INTO device_pairings (attempt_id, token, created_at) VALUES (?,?,?)')
      .run(attempt.id, token, new Date().toISOString());
    pairing = await db.prepare('SELECT * FROM device_pairings WHERE id=?').get(info.lastInsertRowid);
  }

  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
  res.json({ token: pairing.token, pairUrl: `${clientUrl}/pair/${pairing.token}`, status: pairing.status });
});

router.get('/attempts/:attemptId/pairing-status', async (req, res) => {
  const user = await getUser(req);
  const attempt = await db.prepare('SELECT * FROM attempts WHERE id=? AND user_id=?').get(req.params.attemptId, user.id);
  if (!attempt) return res.status(404).json({ error: 'Attempt not found' });
  const pairing = await db.prepare(`SELECT * FROM device_pairings WHERE attempt_id=? ORDER BY id DESC LIMIT 1`).get(attempt.id);
  if (!pairing) return res.json({ status: 'none', snapshotCount: 0, lastSnapshotAt: null });
  res.json({ status: pairing.status, snapshotCount: pairing.snapshot_count, lastSnapshotAt: pairing.last_snapshot_at });
});

router.get('/result/:subjectId', async (req, res) => {
  const user = await getUser(req);
  const subjectId = Number(req.params.subjectId);
  const attempt = await db.prepare(`SELECT * FROM attempts WHERE user_id=? AND subject_id=? AND status='submitted' ORDER BY id DESC LIMIT 1`)
    .get(user.id, subjectId);
  if (!attempt) return res.status(404).json({ error: 'No submitted result for this subject yet.' });
  const questions = await db.prepare('SELECT * FROM questions WHERE set_id=? ORDER BY idx').all(attempt.set_id);
  const finalAnswers = JSON.parse(attempt.answers);
  const evaluation = questions.map(q => {
    const given = finalAnswers[q.idx] || null;
    const optText = (opt) => opt ? q[`option_${opt.toLowerCase()}`] : null;
    return {
      idx: q.idx, question: q.question,
      yourAnswer: optText(given), correctAnswer: optText(q.correct_option),
      isCorrect: given === q.correct_option, explanation: q.explanation,
    };
  });
  res.json({
    score: attempt.score, percentage: attempt.percentage,
    status: attempt.percentage >= 75 ? 'passed' : 'failed',
    total: questions.length, evaluation,
  });
});

router.post('/practical/complete', async (req, res) => {
  const user = await getUser(req);
  const { subjectId } = req.body || {};
  const subject = await db.prepare('SELECT * FROM subjects WHERE id=?').get(subjectId);
  const progress = await db.prepare('SELECT * FROM progress WHERE user_id=? AND subject_id=?').get(user.id, subjectId);
  if (!progress || progress.practical_status !== 'unlocked') {
    return res.status(403).json({ error: 'Practical task is not unlocked for this subject.' });
  }
  await db.prepare(`UPDATE progress SET practical_status='completed' WHERE id=?`).run(progress.id);

  const next = await db.prepare('SELECT * FROM subjects WHERE domain_id=? AND order_index=?').get(subject.domain_id, subject.order_index + 1);
  if (next) {
    const nextProgress = await db.prepare('SELECT * FROM progress WHERE user_id=? AND subject_id=?').get(user.id, next.id);
    if (nextProgress && nextProgress.status === 'locked') {
      await db.prepare(`UPDATE progress SET status='unlocked' WHERE id=?`).run(nextProgress.id);
    }
  } else {
    // This was the last subject in the track — check if the whole course is now done.
    const subjects = await subjectList(user.id, subject.domain_id);
    const courseCompleted = subjects.length > 0 && subjects.every(s => s.status === 'passed' && s.practicalStatus === 'completed');
    if (courseCompleted) {
      const domain = await db.prepare('SELECT * FROM domains WHERE id=?').get(subject.domain_id);
      sendCertificateEmail(user, domain.name).catch(() => {});
    }
  }
  res.json({ ok: true, nextSubjectId: next ? next.id : null });
});

router.post('/violations', async (req, res) => {
  const user = await getUser(req);
  const { subjectId, eventType, description } = req.body || {};
  await db.prepare('INSERT INTO violations (user_id, subject_id, event_type, description, severity, created_at) VALUES (?,?,?,?,?,?)')
    .run(user.id, subjectId || null, eventType, description || null, severityFor(eventType), new Date().toISOString());
  res.json({ ok: true });
});

module.exports = router;
