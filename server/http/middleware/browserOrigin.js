const readMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

function allowedOrigins() {
  if (process.env.APP_ORIGIN) return new Set([new URL(process.env.APP_ORIGIN).origin]);

  const origins = new Set();
  for (const origin of [process.env.INVITATION_ORIGIN, process.env.LMS_DIRECT_API_ORIGIN,
    'http://localhost:5173', 'http://localhost:3000'].filter(Boolean)) {
    const address = new URL(origin);
    origins.add(address.origin);
    if (address.hostname === 'localhost') {
      address.hostname = '127.0.0.1';
      origins.add(address.origin);
    }
  }
  return origins;
}

function isAllowedOrigin(origin) {
  return origin === undefined || allowedOrigins().has(origin);
}

function checkWriteOrigin(req, res, next) {
  if (readMethods.has(req.method) || isAllowedOrigin(req.get('Origin'))) return next();
  return res.status(403).json({ error: 'Откройте приложение с разрешённого адреса' });
}

const corsOptions = { origin: (origin, callback) => callback(null, isAllowedOrigin(origin) && Boolean(origin)) };

module.exports = { checkWriteOrigin, corsOptions, isAllowedOrigin };
