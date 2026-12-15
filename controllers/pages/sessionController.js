'use strict';

const { readCredentials, verifyCredentials } = require('../../services/auth/accountService');
const { beginSession, endSession, readSession } = require('../../services/auth/sessionService');

function safeReturnTo(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) {
    return '/';
  }

  const localOrigin = 'http://lms.local';
  try {
    const destination = new URL(value, localOrigin);
    if (destination.origin !== localOrigin || destination.pathname.startsWith('//')) {
      return '/';
    }

    destination.searchParams.delete('auth');
    return destination.pathname + destination.search;
  } catch (_error) {
    return '/';
  }
}

function loginPage(res, { returnTo, email = '', error = null, status = 200 }) {
  return res.status(status).set('Cache-Control', 'no-store').render('login', {
    title: 'Вход',
    returnTo,
    email,
    error,
  });
}

function renderLogin(req, res) {
  return loginPage(res, { returnTo: safeReturnTo(req.query.returnTo) });
}

async function signIn(req, res) {
  const credentials = readCredentials(req.body);
  const returnTo = safeReturnTo(req.body?.returnTo);
  const { email, password } = credentials;

  if (!email || !password) {
    return loginPage(res, { email, returnTo, error: 'Введите почту и пароль.', status: 400 });
  }

  const user = await verifyCredentials(credentials);
  if (!user) {
    return loginPage(res, { email, returnTo, error: 'Неверная почта или пароль.', status: 401 });
  }

  beginSession(req, res, user);
  return res.redirect(303, returnTo);
}

function signOut(req, res) {
  endSession(req, res);
  return res.redirect(303, '/login');
}

function getSession(req, res) {
  res.set('Cache-Control', 'no-store');
  const session = readSession(req);
  if (!session) return res.status(401).json({ error: 'Sign in required' });
  const { id, email, role } = session;
  return res.json({ user: { id, email, role } });
}

async function createSession(req, res) {
  res.set('Cache-Control', 'no-store');
  const credentials = readCredentials(req.body);
  if (!credentials.email || !credentials.password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await verifyCredentials(credentials);
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });
  beginSession(req, res, user);
  return res.json({ user });
}

function deleteSession(req, res) {
  endSession(req, res);
  return res.status(204).end();
}

module.exports = { renderLogin, signIn, signOut, getSession, createSession, deleteSession };
