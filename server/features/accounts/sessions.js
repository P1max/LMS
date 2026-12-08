const jwt = require('jsonwebtoken');
const { User } = require('../../../db/postgres/models');
const { validId } = require('../academic/store');

async function readSession(token) {
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
  if (!validId(claims?.id) || !Number.isInteger(claims.exp)) return null;
  const user = await User.findByPk(claims.id, {
    attributes: ['id', 'email', 'role', 'groupId', 'subgroup', 'sessionVersion'], raw: true,
  });
  // Tokens issued before the migration stay valid until they expire or the password changes.
  if (!user || user.sessionVersion !== (claims.version ?? 0)) return null;
  return { user, expiresAt: claims.exp * 1000 };
}

module.exports = { readSession };
