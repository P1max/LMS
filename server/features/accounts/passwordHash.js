const { createHash } = require('node:crypto');
const bcrypt = require('bcrypt');

const prefix = 'login-v1$';
const cost = 10;

function passwordMaterial(email, password) {
  return createHash('sha256').update(JSON.stringify([email.trim().toLowerCase(), password])).digest('base64');
}

async function hashPassword(email, password) {
  return prefix + await bcrypt.hash(passwordMaterial(email, password), cost);
}

function hasCurrentHash(hash) {
  return hash.startsWith(prefix);
}

async function verifyPassword(email, password, hash) {
  if (!hasCurrentHash(hash)) return bcrypt.compare(password, hash);
  return bcrypt.compare(passwordMaterial(email, password), hash.slice(prefix.length));
}

module.exports = { hashPassword, verifyPassword, hasCurrentHash };
