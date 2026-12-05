'use strict';

const { courseSchema, studentSchema, lessonSchema } = require('./apiSchemas');

const identifier = { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER };
const timestamp = { type: 'string', format: 'date-time' };
const search = query('search', { type: 'string', maxLength: 100 }, 'Поиск по ресурсу');
const resources = [
  {
    path: '/courses',
    tag: 'Курсы',
    schema: courseSchema,
    filters: [query('status', property(courseSchema.status), 'Статус курса'), search],
    example: {
      title: 'Курс для защиты',
      description: 'Основы веб-разработки',
      teacher: 'Елена Волкова',
      durationHours: 40,
      status: 'draft',
      startDate: '2026-12-14T09:00:00.000Z',
    },
    patch: { status: 'published' },
    deleteConflict: 'У курса есть занятия',
  },
  {
    path: '/students',
    tag: 'Студенты',
    schema: studentSchema,
    filters: [query('group', property(studentSchema.group), 'Учебная группа'), search],
    example: { fullName: 'Иван Петров', email: 'demo.student@lms.local', group: 'ИТ-21' },
    patch: { group: 'ИТ-22' },
    writeConflict: 'Адрес электронной почты уже занят',
  },
  {
    path: '/lessons',
    tag: 'Занятия',
    schema: lessonSchema,
    filters: [query('courseId', property(lessonSchema.courseId), 'Идентификатор курса'), search],
    example: {
      courseId: 1,
      title: 'Основы CSS',
      description: 'Селекторы, свойства и каскад',
      orderNumber: 2,
      durationMinutes: 90,
    },
    patch: { durationMinutes: 110 },
  },
];

function query(name, schema, description) {
  return { name, in: 'query', schema, description };
}

function property(rules) {
  const { type, values, maxLength, minimum, maximum } = rules;
  switch (type) {
    case 'positiveInteger':
      return { ...identifier, minimum: minimum ?? 1, maximum: maximum ?? identifier.maximum };
    case 'positiveNumber':
      return { type: 'number', minimum, maximum };
    case 'date':
      return { ...timestamp, nullable: rules.nullable };
    case 'email':
      return { type: 'string', format: 'email', maxLength };
    default:
      return { type: 'string', minLength: 1, maxLength, enum: values, pattern: '\\S' };
  }
}

function object(properties, required) {
  return { type: 'object', properties, required };
}

function json(schema, example) {
  return { 'application/json': { schema, example } };
}

function response(description, schema) {
  return { description, content: json(schema) };
}

const error = object({ error: { type: 'string' } }, ['error']);
const badRequest = response('Некорректный запрос', error);
const notFound = response('Запись не найдена', error);
const tooLarge = response('Тело запроса превышает допустимый размер', error);
const serverErrors = {
  500: response('Внутренняя ошибка сервера', error),
  503: response('База данных временно недоступна', error),
};

function resourcePaths(resource) {
  const { path, tag, schema, filters, example, patch, writeConflict, deleteConflict } = resource;
  const properties = Object.fromEntries(
    Object.entries(schema).map(([name, rules]) => [name, property(rules)]),
  );
  const required = Object.keys(schema).filter((name) => schema[name].required);
  const record = object({ id: identifier, ...properties, createdAt: timestamp, updatedAt: timestamp });
  const single = object({ data: record }, ['data']);
  const list = object({
    count: { type: 'integer', minimum: 0 },
    data: { type: 'array', items: record },
  }, ['count', 'data']);

  function body(partial = false) {
    const schema = {
      ...object(properties, partial ? undefined : required),
      additionalProperties: false,
      minProperties: 1,
    };
    return { required: true, content: json(schema, partial ? patch : example) };
  }

  const updated = response('Запись обновлена', single);
  const writeErrors = { 400: badRequest, 413: tooLarge, ...serverErrors };
  if (writeConflict) {
    writeErrors[409] = response(writeConflict, error);
  }

  const tags = [tag];
  return {
    [path]: {
      get: {
        tags,
        summary: 'Получить список',
        parameters: filters,
        responses: { 200: response('Список записей', list), 400: badRequest, ...serverErrors },
      },
      post: {
        tags,
        summary: 'Создать запись',
        requestBody: body(),
        responses: {
          201: {
            ...response('Запись создана', single),
            headers: { Location: { description: 'Адрес новой записи', schema: { type: 'string' } } },
          },
          ...writeErrors,
        },
      },
    },
    [path + '/{id}']: {
      parameters: [{ name: 'id', in: 'path', required: true, schema: identifier }],
      get: {
        tags,
        summary: 'Получить запись по ID',
        responses: { 200: response('Запись найдена', single), 400: badRequest, 404: notFound, ...serverErrors },
      },
      put: {
        tags,
        summary: 'Полностью обновить запись',
        requestBody: body(),
        responses: { 200: updated, 404: notFound, ...writeErrors },
      },
      patch: {
        tags,
        summary: 'Изменить переданные поля',
        requestBody: body(true),
        responses: { 200: updated, 404: notFound, ...writeErrors },
      },
      delete: {
        tags,
        summary: 'Удалить запись',
        responses: {
          204: { description: 'Запись удалена, тело ответа пустое' },
          400: badRequest,
          404: notFound,
          ...deleteConflict && { 409: response(deleteConflict, error) },
          ...serverErrors,
        },
      },
    },
  };
}

module.exports = {
  openapi: '3.0.3',
  info: { title: 'LMS REST API · Практическое занятие 2', version: '1.0.0' },
  servers: [{ url: '/api/v1' }],
  tags: [{ name: 'Обзор' }, ...resources.map(({ tag }) => ({ name: tag }))],
  paths: Object.assign({
    '/': {
      get: {
        tags: ['Обзор'],
        summary: 'Получить список ресурсов API',
        responses: {
          200: response('Сведения об API', object({
            name: { type: 'string' },
            resources: { type: 'array', items: { type: 'string' } },
            documentation: { type: 'string' },
          })),
        },
      },
    },
  }, ...resources.map(resourcePaths)),
};
