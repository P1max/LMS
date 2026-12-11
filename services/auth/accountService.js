'use strict';

const { normalizeEmail, hashPassword, checkPassword } = require('./passwordService');
const { User } = require('../../db/models');

function readCredentials(body) {
  return {
    email: normalizeEmail(body?.email),
    password: typeof body?.password === 'string' ? body.password : '',
  };
}

function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

async function verifyCredentials({ email, password }) {
  const user = await User.findOne({ where: { email } });
  if (!user) return null;

  const { valid, needsUpgrade } = await checkPassword(user.email, password, user.passwordHash);
  if (!valid) return null;

  if (needsUpgrade) {
    const passwordHash = await hashPassword(user.email, password);
    await User.update({ passwordHash }, {
      where: { id: user.id, passwordHash: user.passwordHash },
    });
  }
  return publicUser(user);
}

module.exports = { readCredentials, publicUser, verifyCredentials };
