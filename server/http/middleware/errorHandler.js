const { ConnectionError, DatabaseError, ForeignKeyConstraintError } = require('sequelize');

const disconnectCodes = new Set(['57P01', '57P02', '57P03', '53300', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT']);
const schemaCodes = new Set(['42P01', '42703', '3F000']);
const invalidValueCodes = new Set(['23502', '23514', '22001', '22003', '22007', '22P02']);

function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Route not found' });
}

function getErrorResponse(error) {
  if (error.type === 'entity.parse.failed') return [400, 'Invalid JSON in request body'];
  if (error.type === 'entity.too.large') {
    const limit = { 2097152: '2 МБ', 4194304: '4 МБ' }[error.limit] || '100 КБ';
    return [413, `Размер запроса превышает ${limit}`];
  }
  if (error.type === 'encoding.unsupported') return [415, 'Сжатый формат запроса не поддерживается'];
  if (error.name === 'SequelizeValidationError') return [400, error.errors[0].message];
  if (error.name === 'SequelizeUniqueConstraintError') {
    return [409, error.fields?.email ? 'Email already registered' : 'Resource already exists'];
  }
  if (error instanceof ForeignKeyConstraintError) return [409, 'Операция затрагивает связанные данные'];
  if (error.name === 'ValidationError') return [400, error.message];
  if (error.name === 'CastError') return [400, 'Invalid MongoDB document ID'];
  if (error.name === 'MongoServerError' && error.code === 11000) return [409, 'MongoDB document already exists'];

  const sqlCode = error.parent?.code;
  if (error instanceof ConnectionError || (error instanceof DatabaseError &&
      (disconnectCodes.has(sqlCode) || sqlCode?.startsWith('08') || error.parent?.message === 'Connection terminated unexpectedly'))) {
    return [503, 'База данных временно недоступна. Попробуйте позже.'];
  }
  if (error instanceof DatabaseError && invalidValueCodes.has(sqlCode)) return [400, 'Проверьте ограничения полей'];
  if (error instanceof DatabaseError && schemaCodes.has(sqlCode)) return [500, 'Схема базы данных не готова'];
  if (error.code === 'REQUEST_LOG_UNAVAILABLE') return [500, 'Журнал запросов недоступен. Попробуйте позже.'];

  const status = error.status;
  if (Number.isInteger(status) && status >= 400 && status < 600) return [status, error.message];
  return [500, 'Internal server error'];
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const [status, message] = getErrorResponse(error);
  if (status >= 500) {
    console.error('Ошибка обработки запроса:', req.method, req.route?.path, error.name, error.parent?.code || error.cause?.code || error.code);
  }
  if (/^\/catalog\/print\/?$/i.test(req.path) && req.accepts('html')) {
    const title = status === 503 ? 'Каталог временно недоступен' : 'Не удалось открыть каталог';
    return res.status(status).render('error', {
      status, title, message: message === 'Internal server error' ? 'Повторите попытку позже.' : message,
    });
  }
  return res.status(status).json({ error: message });
}

module.exports = { notFoundHandler, errorHandler };
