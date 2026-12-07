'use strict';

const bcrypt = require('bcrypt');
const { User } = require('../models');

function readCredentials(body) {
  return {
    email: typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '',
    password: typeof body?.password === 'string' ? body.password : '',
  };
}

function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

async function verifyCredentials({ email, password }) {
  const user = await User.findOne({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return null;
  }
  return publicUser(user);
}

module.exports = { readCredentials, publicUser, verifyCredentials };
