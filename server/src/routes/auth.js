const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { signStudent, signAdmin } = require('../auth');

const router = express.Router();

router.get('/domains', async (req, res) => {
  const domains = await db.prepare('SELECT id, slug, name FROM domains ORDER BY order_index').all();
  res.json(domains);
});

router.post('/login', async (req, res) => {
  const { rollNumber, password } = req.body || {};
  if (!rollNumber || !password) return res.status(400).json({ error: 'Roll number and password are required' });
  const user = await db.prepare('SELECT * FROM users WHERE roll_number=?').get(String(rollNumber).trim());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid roll number or password' });
  }
  const domain = await db.prepare('SELECT * FROM domains WHERE id=?').get(user.domain_id);
  const token = signStudent(user);
  res.json({ token, user: { id: user.id, name: user.name, rollNumber: user.roll_number, domain } });
});

router.post('/admin-login', async (req, res) => {
  const { username, password } = req.body || {};
  const admin = await db.prepare('SELECT * FROM admins WHERE username=?').get(String(username || '').trim());
  if (!admin || !bcrypt.compareSync(password || '', admin.password_hash)) {
    return res.status(401).json({ error: 'Invalid admin credentials' });
  }
  const token = signAdmin(admin);
  res.json({ token, admin: { username: admin.username, role: admin.role } });
});

module.exports = router;
