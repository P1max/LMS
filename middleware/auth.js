'use strict';

const { SESSION_COOKIE, readToken, readSession } = require('../services/auth/sessionService');
const { isSameOrigin } = require('./sameOrigin');

function requirePageSession(req, res, next) {
  const user = readSession(req);
  if (!user) {
    const returnTo = encodeURIComponent(req.method === 'GET' ? req.originalUrl : '/');
    return res.redirect('/login?returnTo=' + returnTo);
  }

  req.user = user;
  res.set('Cache-Control', 'no-store');
  return next();
}

function authenticate(req, res, next) {
  const authorization = req.get('Authorization');
  const cookieSession = authorization === undefined;
  const token = cookieSession
    ? req.cookies?.[SESSION_COOKIE]
    : authorization.match(/^Bearer (\S+)$/i)?.[1];

  if (!token) {
    return res.status(401).json({ error: 'Authorization token is required' });
  }

  const user = readToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  if (cookieSession && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !isSameOrigin(req)) {
    return res.status(403).json({ error: 'Request must originate from this site' });
  }

  req.user = user;
  res.set('Cache-Control', 'no-store');
  return next();
}

function isAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin role required' });
  }

  return next();
}

function requireAdminPage(req, res, next) {
  if (req.user.role === 'admin') {
    return next();
  }

  return res.status(403).render('error', {
    statusCode: 403,
    title: 'Доступ запрещён',
    message: 'Эта страница доступна только администратору.',
  });
}

module.exports = { authenticate, isAdmin, requirePageSession, requireAdminPage };
