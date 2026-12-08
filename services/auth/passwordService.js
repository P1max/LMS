'use strict';

const { createHash } = require('node:crypto');
const bcrypt = require('bcrypt');

const LOGIN_HASH_PREFIX = 'login-v1$';
const BCRYPT_COST = 10;

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function passwordMaterial(email, password) {
  // A fixed-size digest lets bcrypt use the entire login and password.
  return createHash('sha256')
    .update(JSON.stringify([normalizeEmail(email), password]), 'utf8')
    .digest('base64');
}

async function hashPassword(email, password) {
  return LOGIN_HASH_PREFIX + await bcrypt.hash(passwordMaterial(email, password), BCRYPT_COST);
}

async function checkPassword(email, password, storedHash) {
  if (storedHash.startsWith(LOGIN_HASH_PREFIX)) {
    const valid = await bcrypt.compare(passwordMaterial(email, password), storedHash.slice(LOGIN_HASH_PREFIX.length));
    return { valid, needsUpgrade: false };
  }
  const valid = await bcrypt.compare(password, storedHash);
  // The legacy hash cannot distinguish passwords sharing the first 72 bytes.
  return { valid, needsUpgrade: valid && Buffer.byteLength(password, 'utf8') < 72 };
}

module.exports = { normalizeEmail, hashPassword, checkPassword };
