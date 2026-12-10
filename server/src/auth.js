const jwt = require('jsonwebtoken');
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

function signStudent(user) {
  return jwt.sign({ role: 'student', id: user.id, roll: user.roll_number }, SECRET, { expiresIn: '6h' });
}
function signAdmin(admin) {
  return jwt.sign({ role: 'admin', id: admin.id, username: admin.username, adminRole: admin.role }, SECRET, { expiresIn: '6h' });
}

function requireAuth(role) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Missing token' });
    try {
      const payload = jwt.verify(token, SECRET);
      if (role && payload.role !== role) return res.status(403).json({ error: 'Forbidden' });
      req.auth = payload;
      next();
    } catch (e) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

// Use after requireAuth('admin'). super_admin may always proceed;
// questions_editor is scoped to the question-bank routes only.
function requireAdminRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth || req.auth.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    if (req.auth.adminRole === 'super_admin' || allowedRoles.includes(req.auth.adminRole)) return next();
    return res.status(403).json({ error: 'Your admin role does not have access to this.' });
  };
}

module.exports = { signStudent, signAdmin, requireAuth, requireAdminRole };
