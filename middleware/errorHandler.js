'use strict';

const { ConnectionError, DatabaseError } = require('sequelize');

// PostgreSQL can disconnect an established session during shutdown.
const disconnectCodes = new Set([
  '57P01', '57P02', '57P03', '53300', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT',
]);
const schemaErrorCodes = new Set(['42P01', '42703', '3F000']);
const invalidValueCodes = new Set(['23502', '23514', '22001', '22003', '22007', '22P02']);
const emailConstraints = new Set(['students_email_key', 'users_email_normalized_key']);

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
  const path = req.path.toLowerCase().replace(/\/+$/, '');
  return (
    path === '/api' ||
    path.startsWith('/api/') ||
    path === '/auth' ||
    path.startsWith('/auth/') ||
    path === '/profile' ||
    path.startsWith('/admin/')
  );
}

function sendError(req, res, statusCode, title, message, apiMessage = message) {
  if (!isApiRequest(req) && req.accepts('html')) {
    return res.status(statusCode).render('error', { statusCode, title, message });
  }

  return res.status(statusCode).json({ error: apiMessage });
}

function notFoundHandler(req, res) {
  return sendError(req, res, 404, 'Страница не найдена', req.originalUrl, 'Route not found');
}

function getClientErrorDetails(error) {
  if (error.type === 'entity.parse.failed') {
    return [400, 'Некорректный запрос', 'Некорректный JSON в теле запроса.', 'Invalid JSON in request body'];
  }

  if (error.status === 413 || error.type === 'entity.too.large' || error.type === 'parameters.too.many') {
    return [
      413,
      'Слишком большой запрос',
      'Размер запроса или число полей превышает допустимый предел. Сократите данные и повторите отправку.',
    ];
  }

  if (error.status === 415) {
    return [
      415,
      'Неподдерживаемый формат запроса',
      'Сервер не поддерживает указанную кодировку или способ сжатия запроса.',
    ];
  }

  if (error.name === 'SequelizeUniqueConstraintError') {
    const duplicateEmail = error.fields?.email || emailConstraints.has(error.parent?.constraint);
    return duplicateEmail
      ? [409, 'Почта уже занята', 'Такая почта уже зарегистрирована.', 'Email already registered']
      : [409, 'Запись уже существует', 'Запись с таким значением уже существует.', 'Resource already exists'];
  }

  if (error.name === 'SequelizeForeignKeyConstraintError' && error.index === 'Lessons_courseId_fkey') {
    return [400, 'Курс не найден', 'Укажите существующий курс.', 'courseId must identify an existing course'];
  }

  if (error.name === 'SequelizeValidationError') {
    return [400, 'Некорректные данные', 'Проверьте введённые значения.', error.errors[0].message];
  }

  if (error instanceof DatabaseError && invalidValueCodes.has(error.parent?.code)) {
    return [400, 'Некорректные данные', 'Одно из полей не соответствует ограничениям базы данных.'];
  }

  if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500) {
    return [error.status, 'Запрос отклонён', 'Проверьте параметры запроса и повторите попытку.'];
  }

  return null;
}

function getServerErrorDetails(error) {
  if (isDatabaseUnavailable(error)) {
    return [503, 'База данных недоступна', 'База данных временно недоступна. Попробуйте позже.'];
  }

  if (error instanceof DatabaseError && schemaErrorCodes.has(error.parent?.code)) {
    return [
      500,
      'Ошибка структуры базы данных',
      'Приложение не нашло нужную таблицу или столбец. Проверьте схему PostgreSQL и применённые миграции.',
    ];
  }

  if (error.code === 'REQUEST_LOG_UNAVAILABLE') {
    return [
      500,
      'Журнал запросов недоступен',
      'Не удалось записать журнал logs/requests.log. Проверьте, что по этому пути находится доступный для записи файл, а не каталог.',
    ];
  }

  return [
    500,
    'Ошибка сервера',
    'Во время обработки запроса произошла ошибка.',
    'Internal server error',
  ];
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const clientError = getClientErrorDetails(error);
  if (clientError) {
    return sendError(req, res, ...clientError);
  }

  console.error(error);
  return sendError(req, res, ...getServerErrorDetails(error));
}

module.exports = { notFoundHandler, errorHandler };
