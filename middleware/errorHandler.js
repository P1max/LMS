function notFoundHandler(req, res) {
  res.status(404).json({ error: 'Route not found' });
}

function errorHandler(err, req, res, _next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON in request body' });
  }

  if (err.type === 'entity.too.large') {
    const limit = req.path === '/profile/avatar' && !req.is('application/json') ? '4 МБ' : '100 КБ';
    return res.status(413).json({ error: `Размер запроса превышает ${limit}` });
  }
  if (err.type === 'encoding.unsupported') {
    return res.status(415).json({ error: 'Сжатый формат запроса не поддерживается' });
  }

  if (err.name === 'SequelizeValidationError') {
    return res.status(400).json({ error: err.errors[0].message });
  }

  if (err.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({
      error: err.fields?.email ? 'Email already registered' : 'Resource already exists',
    });
  }

  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: err.message });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid MongoDB document ID' });
  }

  if (err.name === 'MongoServerError' && err.code === 11000) {
    return res.status(409).json({ error: 'MongoDB document already exists' });
  }

  if (!err.status || err.status >= 500) console.error(err);

  return res.status(err.status || 500).json({
    error: err.status ? err.message : 'Internal server error',
  });
}

module.exports = { notFoundHandler, errorHandler };
