const jwt = require('jsonwebtoken');
const { User } = require('../models');

async function authenticate(req, res, next) {
  const authorization = req.get('Authorization');
  const [type, token] = authorization ? authorization.split(' ') : [];

  if (type !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authorization token is required' });
  }

  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET);
  } catch (_error) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  const user = await User.findByPk(claims.id, { attributes: ['id', 'email', 'role', 'groupId'] });
  if (!user) return res.status(401).json({ error: 'Invalid or expired token' });
  req.user = user.get({ plain: true });
  return next();
}

function isAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin role required' });
  }

  return next();
}

module.exports = { authenticate, isAdmin };
