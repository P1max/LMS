'use strict';

function isSameOrigin(req) {
  const source = req.get('Origin') ?? req.get('Referer');
  if (!source) {
    return false;
  }

  try {
    const target = new URL(req.protocol + '://' + req.get('Host'));
    return new URL(source).origin === target.origin;
  } catch (_error) {
    return false;
  }
}

function requireSameOrigin(req, res, next) {
  if (isSameOrigin(req)) {
    return next();
  }

  return res.status(403).render('error', {
    statusCode: 403,
    title: 'Запрос отклонён',
    message: 'Откройте форму на сайте и повторите действие.',
  });
}

module.exports = { isSameOrigin, requireSameOrigin };
