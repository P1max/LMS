'use strict';

const jwt = require('jsonwebtoken');

const SESSION_COOKIE = 'lms_session';
const SESSION_SECONDS = 60 * 60;
const ALGORITHM = 'HS256';

function issueToken(user) {
  return jwt.sign(user, process.env.JWT_SECRET, {
    algorithm: ALGORITHM,
    expiresIn: SESSION_SECONDS,
  });
}

function readToken(token) {
  if (typeof token !== 'string' || !token) {
    return null;
  }
  try {
    const user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: [ALGORITHM] });
    return Number.isSafeInteger(user?.id) && user.id > 0 ? user : null;
  } catch (_error) {
    return null;
  }
}

function cookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure,
    path: '/',
  };
}

function beginSession(req, res, user) {
  res.cookie(SESSION_COOKIE, issueToken(user), {
    ...cookieOptions(req),
    maxAge: SESSION_SECONDS * 1000,
  });
}

function endSession(req, res) {
  res.clearCookie(SESSION_COOKIE, cookieOptions(req));
}

function readSession(req) {
  return readToken(req.cookies?.[SESSION_COOKIE]);
}

module.exports = {
  SESSION_COOKIE,
  issueToken,
  readToken,
  beginSession,
  endSession,
  readSession,
};
