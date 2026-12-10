const express = require('express');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const XLSX = require('xlsx');
const db = require('../db');
const { requireAuth, requireAdminRole } = require('../auth');
const { riskLabel } = require('../violations');
const { notifySetPublished } = require('../webhook');
const { RECORDINGS_DIR, PAIRING_DIR } = require('../paths');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
router.use(requireAuth('admin'));

function batchFilterClause(batch, alias = 'u') {
  // Always reference @batch (even when unused) and always bind it as null —
  // Node's built-in sqlite module throws "Unknown named parameter" if a bound
  // parameter isn't referenced in the SQL, unlike better-sqlite3 which
  // tolerated unused named params silently.
  return `AND (@batch IS NULL OR ${alias}.batch = @batch)`;
}

// ---------- Overview / scores / violations (super_admin only) ----------

router.get('/overview', requireAdminRole(), async (req, res) => {
  const batch = req.query.batch || null;
  const clause = batchFilterClause(batch);
  const totalStudents = (await db.prepare(`SELECT COUNT(*) c FROM users u WHERE 1=1 ${clause}`).get({ batch })).c;
  const avgRow = await db.prepare(`SELECT AVG(a.percentage) a FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.status='submitted' ${clause}`).get({ batch });
  const passCount = (await db.prepare(`SELECT COUNT(*) c FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.status='submitted' AND a.percentage>=75 ${clause}`).get({ batch })).c;
  const submittedCount = (await db.prepare(`SELECT COUNT(*) c FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.status='submitted' ${clause}`).get({ batch })).c;
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const violationsToday = (await db.prepare(`SELECT COUNT(*) c FROM violations v JOIN users u ON u.id=v.user_id WHERE v.created_at>=@since ${clause}`).get({ since, batch })).c;

  const riskRows = await db.prepare(`
    SELECT u.id, COALESCE(SUM(v.severity),0) risk FROM users u
    LEFT JOIN violations v ON v.user_id = u.id
    WHERE 1=1 ${clause}
    GROUP BY u.id
  `).all({ batch });
  const riskSummary = { high: 0, medium: 0, low: 0, none: 0 };
  riskRows.forEach(r => { riskSummary[riskLabel(r.risk)]++; });

  res.json({
    totalStudents,
    averageScore: avgRow.a ? Math.round(avgRow.a * 10) / 10 : 0,
    passRate: submittedCount ? Math.round((passCount / submittedCount) * 100) : 0,
    violationsToday,
    riskSummary,
  });
});

router.get('/scores', requireAdminRole(), async (req, res) => {
  const batch = req.query.batch || null;
  const clause = batchFilterClause(batch);
  const rows = await db.prepare(`
    SELECT a.id, u.roll_number, u.name, u.batch, s.name as subject, a.percentage, a.submitted_at, a.recording_path,
      CASE WHEN a.percentage>=75 THEN 'PASS' ELSE 'FAIL' END as status
    FROM attempts a
    JOIN users u ON u.id=a.user_id
    JOIN subjects s ON s.id=a.subject_id
    WHERE a.status='submitted' ${clause}
    ORDER BY a.submitted_at DESC LIMIT 300
  `).all({ batch });
  res.json(rows.map(r => ({ ...r, hasRecording: !!r.recording_path })));
});

router.get('/violations', requireAdminRole(), async (req, res) => {
  const batch = req.query.batch || null;
  const clause = batchFilterClause(batch);
  const rows = await db.prepare(`
    SELECT v.id, v.created_at, u.id as user_id, u.roll_number, u.name, u.batch, v.event_type, v.description, v.severity
    FROM violations v JOIN users u ON u.id=v.user_id
    WHERE 1=1 ${clause}
    ORDER BY v.created_at DESC LIMIT 300
  `).all({ batch });
  res.json(rows);
});

// Per-student rolled-up risk score, so admins can triage instead of reading a flat log.
router.get('/risk-scores', requireAdminRole(), async (req, res) => {
  const batch = req.query.batch || null;
  const clause = batchFilterClause(batch);
  const rows = await db.prepare(`
    SELECT u.id, u.roll_number, u.name, u.batch, COALESCE(SUM(v.severity),0) riskScore, COUNT(v.id) violationCount
    FROM users u LEFT JOIN violations v ON v.user_id = u.id
    WHERE 1=1 ${clause}
    GROUP BY u.id
    HAVING riskScore > 0
    ORDER BY riskScore DESC LIMIT 100
  `).all({ batch });
  res.json(rows.map(r => ({ ...r, riskLabel: riskLabel(r.riskScore) })));
});

router.get('/batches', requireAdminRole(), async (req, res) => {
  const rows = await db.prepare(`SELECT DISTINCT batch FROM users WHERE batch IS NOT NULL AND batch != '' ORDER BY batch`).all();
  res.json(rows.map(r => r.batch));
});

router.delete('/history', requireAdminRole(), async (req, res) => {
  await db.prepare('DELETE FROM violations').run();
  await db.prepare(`DELETE FROM attempts WHERE status='submitted'`).run();
  res.json({ ok: true });
});

// ---------- Student results (super_admin only) ----------
// One row per student with their latest submitted result, for the Results
// tab's list view; the detail view (below) pulls every attempt for one
// student so admins can see their full test history in one place.

router.get('/results', requireAdminRole(), async (req, res) => {
  const batch = req.query.batch || null;
  const clause = batchFilterClause(batch);
  const students = await db.prepare(`
    SELECT u.id, u.roll_number, u.name, u.batch, d.name as domain
    FROM users u JOIN domains d ON d.id=u.domain_id
    WHERE 1=1 ${clause}
    ORDER BY u.name
  `).all({ batch });

  const results = [];
  for (const u of students) {
    const latest = await db.prepare(`
      SELECT a.percentage, a.submitted_at, s.name as subject,
        CASE WHEN a.percentage>=75 THEN 'PASS' ELSE 'FAIL' END as status
      FROM attempts a JOIN subjects s ON s.id=a.subject_id
      WHERE a.user_id=? AND a.status='submitted'
      ORDER BY a.submitted_at DESC LIMIT 1
    `).get(u.id);
    const totalAttempts = (await db.prepare(`SELECT COUNT(*) c FROM attempts WHERE user_id=? AND status='submitted'`).get(u.id)).c;
    results.push({ ...u, latest: latest || null, totalAttempts });
  }
  res.json(results);
});

router.get('/results/:id', requireAdminRole(), async (req, res) => {
  const student = await db.prepare(`
    SELECT u.* , d.name as domain_name FROM users u JOIN domains d ON d.id=u.domain_id WHERE u.id=?
  `).get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });

  const attempts = await db.prepare(`
    SELECT a.id, a.subject_id, s.name as subject, a.percentage, a.score, a.started_at, a.submitted_at,
      a.recording_path, qs.set_no,
      CASE WHEN a.percentage>=75 THEN 'PASS' ELSE 'FAIL' END as status
    FROM attempts a
    JOIN subjects s ON s.id=a.subject_id
    JOIN question_sets qs ON qs.id=a.set_id
    WHERE a.user_id=? AND a.status='submitted'
    ORDER BY a.submitted_at DESC
  `).all(student.id);

  const attemptsWithExtras = [];
  for (const a of attempts) {
    const violationCount = (await db.prepare(`SELECT COUNT(*) c FROM violations WHERE user_id=? AND subject_id=?`).get(student.id, a.subject_id)).c;
    const pairing = await db.prepare(`SELECT status, snapshot_count FROM device_pairings WHERE attempt_id=? ORDER BY id DESC LIMIT 1`).get(a.id);
    attemptsWithExtras.push({
      ...a,
      hasRecording: !!a.recording_path,
      violationCount,
      pairingStatus: pairing?.status ?? null,
      pairingSnapshots: pairing?.snapshot_count ?? 0,
    });
  }

  const progress = await db.prepare(`
    SELECT p.subject_id, s.name as subject_name, p.status, p.percentage, p.practical_status
    FROM progress p JOIN subjects s ON s.id=p.subject_id
    WHERE p.user_id=? ORDER BY s.order_index
  `).all(student.id);

  const totalViolations = (await db.prepare(`SELECT COUNT(*) c FROM violations WHERE user_id=?`).get(student.id)).c;

  res.json({
    student: {
      id: student.id, rollNumber: student.roll_number, name: student.name,
      batch: student.batch, email: student.email, domain: student.domain_name,
    },
    attempts: attemptsWithExtras,
    progress,
    totalViolations,
  });
});

// ---------- Analytics (super_admin only) ----------

router.get('/analytics', requireAdminRole(), async (req, res) => {
  const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
  const trendRows = await db.prepare(`
    SELECT substr(submitted_at, 1, 10) as day,
      COUNT(*) as submissions,
      SUM(CASE WHEN percentage>=75 THEN 1 ELSE 0 END) as passes
    FROM attempts
    WHERE status='submitted' AND submitted_at >= ?
    GROUP BY day ORDER BY day
  `).all(since);
  const passRateTrend = trendRows.map(r => ({
    date: r.day,
    submissions: r.submissions,
    passRate: r.submissions ? Math.round((r.passes / r.submissions) * 100) : 0,
  }));

  const subjectRows = await db.prepare(`
    SELECT s.id, s.name,
      COUNT(a.id) as submissions,
      AVG(a.percentage) as avgPercentage,
      SUM(CASE WHEN a.percentage>=75 THEN 1 ELSE 0 END) as passes
    FROM subjects s
    LEFT JOIN attempts a ON a.subject_id = s.id AND a.status='submitted'
    GROUP BY s.id ORDER BY s.order_index
  `).all();
  const subjectDifficulty = subjectRows.map(r => ({
    subject: r.name,
    submissions: r.submissions,
    avgPercentage: r.avgPercentage ? Math.round(r.avgPercentage) : null,
    passRate: r.submissions ? Math.round((r.passes / r.submissions) * 100) : null,
  }));

  res.json({ passRateTrend, subjectDifficulty });
});

// ---------- Export to Excel (super_admin only) ----------

router.get('/export/scores.xlsx', requireAdminRole(), async (req, res) => {
  const rows = await db.prepare(`
    SELECT u.roll_number as "Roll Number", u.name as "Name", u.batch as "Batch", s.name as "Subject",
      a.percentage as "Percentage", CASE WHEN a.percentage>=75 THEN 'PASS' ELSE 'FAIL' END as "Status",
      a.submitted_at as "Submitted At"
    FROM attempts a JOIN users u ON u.id=a.user_id JOIN subjects s ON s.id=a.subject_id
    WHERE a.status='submitted' ORDER BY a.submitted_at DESC
  `).all();
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Scores');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="scores-export.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

router.get('/export/violations.xlsx', requireAdminRole(), async (req, res) => {
  const rows = await db.prepare(`
    SELECT v.created_at as "Time", u.roll_number as "Roll Number", u.name as "Name",
      v.event_type as "Event", v.severity as "Severity", v.description as "Description"
    FROM violations v JOIN users u ON u.id=v.user_id ORDER BY v.created_at DESC
  `).all();
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Violations');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="violations-export.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

// Stream a student's screen recording for a submitted attempt.
router.get('/attempts/:id/recording', requireAdminRole(), async (req, res) => {
  const attempt = await db.prepare('SELECT * FROM attempts WHERE id=?').get(req.params.id);
  if (!attempt || !attempt.recording_path) return res.status(404).json({ error: 'No recording for this attempt.' });
  const filePath = path.join(RECORDINGS_DIR, attempt.recording_path);
  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Recording file not found on disk.' });
  });
});

// Secondary-device snapshots for a submitted attempt — lists filenames so
// the admin UI can build thumbnail URLs, each served by the route below.
router.get('/attempts/:id/pairing', requireAdminRole(), async (req, res) => {
  const pairing = await db.prepare(`SELECT * FROM device_pairings WHERE attempt_id=? ORDER BY id DESC LIMIT 1`).get(req.params.id);
  if (!pairing) return res.json({ status: 'none', snapshots: [] });
  const dir = path.join(PAIRING_DIR, String(req.params.id));
  const snapshots = fs.existsSync(dir) ? fs.readdirSync(dir).sort().reverse() : [];
  res.json({ status: pairing.status, snapshotCount: pairing.snapshot_count, snapshots });
});

router.get('/attempts/:id/pairing/:filename', requireAdminRole(), async (req, res) => {
  const filePath = path.join(PAIRING_DIR, String(req.params.id), req.params.filename);
  res.sendFile(filePath, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Snapshot not found on disk.' });
  });
});

// ---------- Student management (super_admin only) ----------

router.get('/students', requireAdminRole(), async (req, res) => {
  const rows = await db.prepare(`
    SELECT u.id, u.roll_number, u.name, u.batch, u.email, d.name as domain, u.created_at
    FROM users u JOIN domains d ON d.id = u.domain_id
    ORDER BY u.created_at DESC
  `).all();
  res.json(rows);
});

router.get('/students/template', requireAdminRole(), async (req, res) => {
  const header = ['Roll Number', 'Name', 'Password', 'Domain Slug', 'Batch', 'Email'];
  const domainSlugs = (await db.prepare('SELECT slug FROM domains ORDER BY order_index').all()).map(d => d.slug).join(' | ');
  const sample = ['102', 'Divya R', 'student123', 'mern-fullstack', 'Dec 2026 Batch', 'divya@example.com'];
  const ws = XLSX.utils.aoa_to_sheet([header, sample, [`Valid domain slugs: ${domainSlugs}`]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Students');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="student-import-template.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

router.post('/students', requireAdminRole(), async (req, res) => {
  const { rollNumber, name, password, domainId, batch, email } = req.body || {};
  const roll = String(rollNumber || '').trim();
  const studentName = String(name || '').trim();
  if (!roll || !studentName || !password || !domainId) {
    return res.status(400).json({ error: 'Roll number, name, password and domain are required' });
  }
  const domain = await db.prepare('SELECT * FROM domains WHERE id=?').get(domainId);
  if (!domain) return res.status(400).json({ error: 'Unknown domain' });
  const existing = await db.prepare('SELECT id FROM users WHERE roll_number=?').get(roll);
  if (existing) return res.status(409).json({ error: 'A student with that roll number already exists' });

  const info = await db.prepare('INSERT INTO users (roll_number, name, password_hash, domain_id, batch, email, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(roll, studentName, bcrypt.hashSync(String(password), 10), domain.id, batch?.trim() || null, email?.trim() || null, new Date().toISOString());
  const student = await db.prepare(`
    SELECT u.id, u.roll_number, u.name, u.batch, u.email, d.name as domain, u.created_at
    FROM users u JOIN domains d ON d.id=u.domain_id WHERE u.id=?
  `).get(info.lastInsertRowid);
  res.json(student);
});

router.delete('/students/:id', requireAdminRole(), async (req, res) => {
  const student = await db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!student) return res.status(404).json({ error: 'Student not found' });
  await db.prepare('DELETE FROM users WHERE id=?').run(student.id);
  res.json({ ok: true });
});

router.post('/students/upload', requireAdminRole(), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  let rows;
  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  } catch (e) {
    return res.status(400).json({ error: 'Could not parse the Excel file.' });
  }

  const domains = await db.prepare('SELECT * FROM domains').all();
  const domainBySlug = Object.fromEntries(domains.map(d => [d.slug, d]));
  const errors = [];
  let created = 0, updated = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const roll = String(row['Roll Number'] || '').trim();
    const name = String(row['Name'] || '').trim();
    const password = String(row['Password'] || '').trim();
    const domainSlug = String(row['Domain Slug'] || '').trim();
    const batch = String(row['Batch'] || '').trim() || null;
    const email = String(row['Email'] || '').trim() || null;

    if (!roll || !name || !domainSlug) { errors.push(`Row ${i + 2}: Roll Number, Name and Domain Slug are required`); continue; }
    const domain = domainBySlug[domainSlug];
    if (!domain) { errors.push(`Row ${i + 2}: unknown Domain Slug "${domainSlug}"`); continue; }

    const existing = await db.prepare('SELECT * FROM users WHERE roll_number=?').get(roll);
    if (existing) {
      const passwordHash = password ? bcrypt.hashSync(password, 10) : existing.password_hash;
      await db.prepare('UPDATE users SET name=?, domain_id=?, batch=?, email=?, password_hash=? WHERE id=?')
        .run(name, domain.id, batch, email, passwordHash, existing.id);
      updated++;
    } else {
      if (!password) { errors.push(`Row ${i + 2}: Password is required for new student "${roll}"`); continue; }
      await db.prepare('INSERT INTO users (roll_number, name, password_hash, domain_id, batch, email, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(roll, name, bcrypt.hashSync(password, 10), domain.id, batch, email, new Date().toISOString());
      created++;
    }
  }

  res.json({ ok: true, created, updated, totalRows: rows.length, errors });
});

// ---------- Admin user management (super_admin only) ----------

router.get('/admins', requireAdminRole(), async (req, res) => {
  res.json(await db.prepare('SELECT id, username, role FROM admins ORDER BY id').all());
});

router.post('/admins', requireAdminRole(), async (req, res) => {
  const { username, password, role } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });
  const finalRole = role === 'questions_editor' ? 'questions_editor' : 'super_admin';
  try {
    const info = await db.prepare('INSERT INTO admins (username, password_hash, role) VALUES (?,?,?)')
      .run(String(username).trim(), bcrypt.hashSync(password, 10), finalRole);
    res.json({ ok: true, id: info.lastInsertRowid });
  } catch (e) {
    res.status(409).json({ error: 'That username already exists.' });
  }
});

router.delete('/admins/:id', requireAdminRole(), async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.auth.id) return res.status(400).json({ error: "You can't delete your own account." });
  const target = await db.prepare('SELECT * FROM admins WHERE id=?').get(id);
  if (!target) return res.status(404).json({ error: 'Admin not found' });
  if (target.role === 'super_admin') {
    const superCount = (await db.prepare(`SELECT COUNT(*) c FROM admins WHERE role='super_admin'`).get()).c;
    if (superCount <= 1) return res.status(400).json({ error: 'At least one super admin must remain.' });
  }
  await db.prepare('DELETE FROM admins WHERE id=?').run(id);
  res.json({ ok: true });
});

// ---------- Question bank (super_admin + questions_editor) ----------

router.get('/domains', async (req, res) => {
  const domains = await db.prepare('SELECT * FROM domains ORDER BY order_index').all();
  const withSubjects = [];
  for (const d of domains) {
    withSubjects.push({
      ...d,
      subjects: await db.prepare('SELECT * FROM subjects WHERE domain_id=? ORDER BY order_index').all(d.id),
    });
  }
  res.json(withSubjects);
});

function slugify(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

router.post('/domains', requireAdminRole('questions_editor'), async (req, res) => {
  const { name } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Domain name is required' });
  const slug = slugify(name);
  if (!slug) return res.status(400).json({ error: 'Could not derive a slug from that name' });
  const existing = await db.prepare('SELECT id FROM domains WHERE slug=?').get(slug);
  if (existing) return res.status(409).json({ error: 'A domain with that name already exists' });
  const maxOrder = (await db.prepare('SELECT MAX(order_index) AS m FROM domains').get()).m;
  const info = await db.prepare('INSERT INTO domains (slug, name, order_index) VALUES (?,?,?)')
    .run(slug, name.trim(), (maxOrder ?? -1) + 1);
  const domain = await db.prepare('SELECT * FROM domains WHERE id=?').get(info.lastInsertRowid);
  res.json({ ...domain, subjects: [] });
});

router.delete('/domains/:id', requireAdminRole(), async (req, res) => {
  const domain = await db.prepare('SELECT * FROM domains WHERE id=?').get(req.params.id);
  if (!domain) return res.status(404).json({ error: 'Domain not found' });
  const inUse = (await db.prepare('SELECT COUNT(*) AS c FROM users WHERE domain_id=?').get(domain.id)).c;
  if (inUse > 0) return res.status(409).json({ error: `Cannot delete — ${inUse} student(s) are assigned to this domain` });
  await db.prepare('DELETE FROM domains WHERE id=?').run(domain.id);
  res.json({ ok: true });
});

router.post('/subjects', requireAdminRole('questions_editor'), async (req, res) => {
  const { domainId, name } = req.body || {};
  if (!domainId) return res.status(400).json({ error: 'domainId is required' });
  if (!name || !name.trim()) return res.status(400).json({ error: 'Module name is required' });
  const domain = await db.prepare('SELECT * FROM domains WHERE id=?').get(domainId);
  if (!domain) return res.status(404).json({ error: 'Domain not found' });
  const slug = slugify(name);
  if (!slug) return res.status(400).json({ error: 'Could not derive a slug from that name' });
  const existing = await db.prepare('SELECT id FROM subjects WHERE domain_id=? AND slug=?').get(domainId, slug);
  if (existing) return res.status(409).json({ error: 'A module with that name already exists in this domain' });
  const maxOrder = (await db.prepare('SELECT MAX(order_index) AS m FROM subjects WHERE domain_id=?').get(domainId)).m;
  const info = await db.prepare('INSERT INTO subjects (domain_id, slug, name, order_index) VALUES (?,?,?,?)')
    .run(domainId, slug, name.trim(), (maxOrder ?? -1) + 1);
  const subject = await db.prepare('SELECT * FROM subjects WHERE id=?').get(info.lastInsertRowid);
  res.json(subject);
});

router.delete('/subjects/:id', requireAdminRole(), async (req, res) => {
  const subject = await db.prepare('SELECT * FROM subjects WHERE id=?').get(req.params.id);
  if (!subject) return res.status(404).json({ error: 'Module not found' });
  const inUse = (await db.prepare('SELECT COUNT(*) AS c FROM progress WHERE subject_id=?').get(subject.id)).c;
  if (inUse > 0) return res.status(409).json({ error: 'Cannot delete — students already have progress on this module' });
  await db.prepare('DELETE FROM subjects WHERE id=?').run(subject.id);
  res.json({ ok: true });
});

router.get('/subjects/:id/sets', requireAdminRole('questions_editor'), async (req, res) => {
  const subjectId = Number(req.params.id);
  const sets = await db.prepare('SELECT * FROM question_sets WHERE subject_id=? ORDER BY set_no').all(subjectId);
  res.json(sets);
});

router.get('/sets/:id', requireAdminRole('questions_editor'), async (req, res) => {
  const set = await db.prepare('SELECT * FROM question_sets WHERE id=?').get(req.params.id);
  if (!set) return res.status(404).json({ error: 'Set not found' });
  const questions = await db.prepare('SELECT * FROM questions WHERE set_id=? ORDER BY idx').all(set.id);
  res.json({ set, questions });
});

router.post('/sets/:id/publish', requireAdminRole('questions_editor'), async (req, res) => {
  const set = await db.prepare('SELECT * FROM question_sets WHERE id=?').get(req.params.id);
  if (!set) return res.status(404).json({ error: 'Set not found' });
  await db.prepare(`UPDATE question_sets SET status='published' WHERE id=?`).run(set.id);

  const subject = await db.prepare('SELECT * FROM subjects WHERE id=?').get(set.subject_id);
  const domain = subject ? await db.prepare('SELECT * FROM domains WHERE id=?').get(subject.domain_id) : null;
  notifySetPublished({
    domainName: domain?.name, subjectName: subject?.name,
    setNo: set.set_no, questionCount: set.question_count,
  }).catch(() => {});

  res.json({ ok: true });
});

router.delete('/sets/:id', requireAdminRole('questions_editor'), async (req, res) => {
  const set = await db.prepare('SELECT * FROM question_sets WHERE id=?').get(req.params.id);
  if (!set) return res.status(404).json({ error: 'Set not found' });
  await db.prepare('DELETE FROM questions WHERE set_id=?').run(set.id);
  await db.prepare(`UPDATE question_sets SET status='empty', question_count=0, updated_at=NULL WHERE id=?`).run(set.id);
  res.json({ ok: true });
});

// Edit a single question in place, without re-uploading its whole set.
router.patch('/questions/:id', requireAdminRole('questions_editor'), async (req, res) => {
  const q = await db.prepare('SELECT * FROM questions WHERE id=?').get(req.params.id);
  if (!q) return res.status(404).json({ error: 'Question not found' });
  const b = req.body || {};
  const correct = (b.correctOption || q.correct_option).toUpperCase();
  if (!['A', 'B', 'C', 'D'].includes(correct)) return res.status(400).json({ error: 'Correct option must be A, B, C or D' });
  const difficulty = ['easy', 'medium', 'hard'].includes(b.difficulty) ? b.difficulty : q.difficulty;
  await db.prepare(`UPDATE questions SET question=?, option_a=?, option_b=?, option_c=?, option_d=?, correct_option=?, explanation=?, difficulty=? WHERE id=?`)
    .run(
      b.question ?? q.question, b.optionA ?? q.option_a, b.optionB ?? q.option_b,
      b.optionC ?? q.option_c, b.optionD ?? q.option_d, correct, b.explanation ?? q.explanation, difficulty, q.id
    );
  res.json({ ok: true, question: await db.prepare('SELECT * FROM questions WHERE id=?').get(q.id) });
});

// Template download: Set No | Question | Option A | Option B | Option C | Option D | Correct Answer | Explanation | Difficulty
router.get('/template', requireAdminRole('questions_editor'), async (req, res) => {
  const header = ['Set No', 'Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Explanation', 'Difficulty'];
  const sample = [1, 'Which tag defines a hyperlink?', '<link>', '<a>', '<href>', '<nav>', 'B', 'The <a> tag with an href attribute creates a hyperlink.', 'easy'];
  const note = ['(Pool-mode upload: leave Set No blank/ignored — rows auto-split into 20 balanced sets by Difficulty)'];
  const ws = XLSX.utils.aoa_to_sheet([header, sample, note]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Questions');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Disposition', 'attachment; filename="question-bank-template.xlsx"');
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.send(buf);
});

function parseQuestionRows(rows) {
  const parsed = [];
  const errors = [];
  rows.forEach((row, i) => {
    const question = String(row['Question'] || '').trim();
    const a = String(row['Option A'] || '').trim();
    const b = String(row['Option B'] || '').trim();
    const c = String(row['Option C'] || '').trim();
    const d = String(row['Option D'] || '').trim();
    let correct = String(row['Correct Answer'] || '').trim().toUpperCase();
    const explanation = String(row['Explanation'] || '').trim();
    let difficulty = String(row['Difficulty'] || '').trim().toLowerCase();
    if (!['easy', 'medium', 'hard'].includes(difficulty)) difficulty = 'medium';
    const setNo = row['Set No'] !== undefined && row['Set No'] !== '' ? Number(row['Set No']) : null;

    if (!question || !a || !b || !c || !d) { errors.push(`Row ${i + 2}: missing question or options`); return; }
    if (!['A', 'B', 'C', 'D'].includes(correct)) { errors.push(`Row ${i + 2}: Correct Answer must be A, B, C or D`); return; }
    parsed.push({ q: question, a, b, c, d, correct, exp: explanation || null, difficulty, setNo });
  });
  return { parsed, errors };
}

async function writeSet(subjectId, setNo, questions, uploadedBy) {
  let set = await db.prepare('SELECT * FROM question_sets WHERE subject_id=? AND set_no=?').get(subjectId, setNo);
  let setId;
  if (set) {
    setId = set.id;
    await db.prepare('DELETE FROM questions WHERE set_id=?').run(setId);
    await db.prepare(`UPDATE question_sets SET status='draft', question_count=?, updated_at=?, uploaded_by=? WHERE id=?`)
      .run(questions.length, new Date().toISOString(), uploadedBy, setId);
  } else {
    const info = await db.prepare(`INSERT INTO question_sets (subject_id, set_no, status, question_count, updated_at, uploaded_by)
      VALUES (?,?,'draft',?,?,?)`).run(subjectId, setNo, questions.length, new Date().toISOString(), uploadedBy);
    setId = info.lastInsertRowid;
  }
  const insertQ = db.prepare(`INSERT INTO questions
    (set_id, idx, question, option_a, option_b, option_c, option_d, correct_option, explanation, difficulty)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    await insertQ.run(setId, i + 1, q.q, q.a, q.b, q.c, q.d, q.correct, q.exp, q.difficulty);
  }
  return { setId, setNo, questionCount: questions.length };
}

// Bulk upload. Two modes (form field "mode"):
//  - "fixed" (default): rows must carry a Set No 1-20; grouped and upserted per set.
//  - "pool": rows need no Set No — the whole sheet is one question pool, auto-split
//    into up to 20 sets with each difficulty spread as evenly across sets as possible.
router.post('/subjects/:id/upload', requireAdminRole('questions_editor'), upload.single('file'), async (req, res) => {
  const subjectId = Number(req.params.id);
  const subject = await db.prepare('SELECT * FROM subjects WHERE id=?').get(subjectId);
  if (!subject) return res.status(404).json({ error: 'Subject not found' });
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const mode = req.body.mode === 'pool' ? 'pool' : 'fixed';

  let rows;
  try {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
    rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  } catch (e) {
    return res.status(400).json({ error: 'Could not parse the Excel file. Make sure it is a valid .xlsx file.' });
  }

  const { parsed, errors } = parseQuestionRows(rows);
  const affected = [];

  if (mode === 'fixed') {
    const bySet = {};
    parsed.forEach((q, i) => {
      if (!q.setNo || q.setNo < 1 || q.setNo > 20) { errors.push(`Row ${i + 2}: Set No must be 1-20 in fixed mode`); return; }
      (bySet[q.setNo] = bySet[q.setNo] || []).push(q);
    });
    for (const [setNo, questions] of Object.entries(bySet)) {
      affected.push(await writeSet(subjectId, Number(setNo), questions, req.auth.username));
    }
  } else {
    // Pool mode: bucket by difficulty, then round-robin deal into 20 sets so
    // each set gets a similar easy/medium/hard mix instead of being skewed.
    const SET_COUNT = 20;
    const buckets = { easy: [], medium: [], hard: [] };
    parsed.forEach(q => buckets[q.difficulty].push(q));
    Object.values(buckets).forEach(list => {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
    });
    const sets = Array.from({ length: SET_COUNT }, () => []);
    let cursor = 0;
    ['easy', 'medium', 'hard'].forEach(level => {
      buckets[level].forEach(q => {
        sets[cursor % SET_COUNT].push(q);
        cursor++;
      });
    });
    for (let i = 0; i < sets.length; i++) {
      const questions = sets[i];
      if (questions.length === 0) continue; // leave unused sets untouched rather than wiping them empty
      affected.push(await writeSet(subjectId, i + 1, questions, req.auth.username));
    }
  }

  res.json({
    ok: true,
    mode,
    setsAffected: affected.sort((x, y) => x.setNo - y.setNo),
    totalQuestions: parsed.length,
    errors,
  });
});

module.exports = router;
