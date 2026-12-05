'use strict';

const { ConnectionError, DatabaseError } = require('sequelize');

// PostgreSQL can disconnect an established session during shutdown.
const disconnectCodes = new Set([
  '57P01', '57P02', '57P03', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT',
]);

function isDatabaseUnavailable(error) {
  const driverError = error.parent;
  return error instanceof ConnectionError || (
    error instanceof DatabaseError && (
      disconnectCodes.has(driverError?.code) ||
      driverError?.code?.startsWith('08') ||
      driverError?.message === 'Connection terminated unexpectedly'
    )
  );
}

function isApiRequest(req) {
  const path = req.path;
  return (
    path === '/api' ||
    path.startsWith('/api/') ||
    path === '/courses' ||
    path.startsWith('/courses/') ||
    path === '/auth' ||
    path.startsWith('/auth/') ||
    path === '/profile' ||
    path === '/admin' ||
    path.startsWith('/admin/')
  );
}

function notFoundHandler(req, res) {
  if (!isApiRequest(req) && req.accepts('html')) {
    return res.status(404).render('404', {
      title: 'Страница не найдена',
      path: req.originalUrl,
    });
  }

  return res.status(404).json({ error: 'Route not found' });
}

function getPublicErrorDetails(error) {
  if (isDatabaseUnavailable(error)) {
    return {
      statusCode: 503,
      title: 'База данных недоступна',
      message: 'База данных временно недоступна. Попробуйте позже.',
    };
  }

  switch (error.code) {
    case 'REQUEST_LOG_UNAVAILABLE':
      return {
        title: 'Журнал запросов недоступен',
        message: [
          'Не удалось записать журнал logs/requests.log.',
          'Проверьте, что по этому пути находится доступный для записи файл, а не каталог.',
        ].join(' '),
      };
    default:
      return null;
  }
}

function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    return _next(err);
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON in request body' });
  }

  if (err.name === 'SequelizeValidationError') {
    return res.status(400).json({ error: err.errors[0].message });
  }

  if (err.name === 'SequelizeForeignKeyConstraintError' && err.index === 'Lessons_courseId_fkey') {
    return res.status(400).json({ error: 'courseId must identify an existing course' });
  }

  if (err.name === 'SequelizeUniqueConstraintError') {
    const emailConstraints = ['students_email_key', 'users_email_normalized_key'];
    const isEmailConflict = err.fields?.email || emailConstraints.includes(err.parent?.constraint);
    return res.status(409).json({
      error: isEmailConflict ? 'Email already registered' : 'Resource already exists',
    });
  }

  const isOversizedRequest =
    err.status === 413 ||
    err.type === 'entity.too.large' ||
    err.type === 'parameters.too.many';

  if (isOversizedRequest) {
    const message = [
      'Размер запроса или число полей превышает допустимый предел.',
      'Сократите данные и повторите отправку.',
    ].join(' ');

    if (!isApiRequest(req) && req.accepts('html')) {
      return res.status(413).render('500', {
        statusCode: 413,
        title: 'Слишком большой запрос',
        message,
      });
    }

    return res.status(413).json({ error: message });
  }

  console.error(err);
  const publicDetails = getPublicErrorDetails(err);

  if (!isApiRequest(req) && req.accepts('html')) {
    const statusCode = publicDetails?.statusCode ?? 500;
    return res.status(statusCode).render('500', {
      statusCode,
      title: publicDetails?.title || 'Ошибка сервера',
      message:
        publicDetails?.message || 'Во время обработки запроса произошла ошибка.',
    });
  }

  return res.status(publicDetails?.statusCode ?? err.status ?? 500).json({
    error: publicDetails?.message || (err.status ? err.message : 'Internal server error'),
  });
}

module.exports = { notFoundHandler, errorHandler };
