const { readSession } = require('../../features/accounts/sessions');

async function authenticate(req, res, next) {
  const authorization = req.get('Authorization');
  const [type, token] = authorization ? authorization.split(' ') : [];

  if (type !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authorization token is required' });
  }

  const session = await readSession(token);
  if (!session) return res.status(401).json({ error: 'Войдите в систему снова' });
  req.user = session.user;
  return next();
}

function isAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin role required' });
  }

  return next();
}

module.exports = { authenticate, isAdmin };
