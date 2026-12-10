const constraints = require('../../features/courses/constraints.json');

const responses = {
  200: 'Данные возвращены', 201: 'Запись создана', 202: 'Запрос принят', 204: 'Запись удалена',
  400: 'Некорректные данные', 401: 'Требуется вход', 403: 'Недостаточно прав',
  404: 'Запись не найдена', 409: 'Конфликт данных', 428: 'Ожидается версия курса',
};
const bearer = [{ bearerAuth: [] }];
const pathId = (name) => ({ name, in: 'path', required: true, schema: { type: 'integer', minimum: 1 } });
const revision = { name: 'If-Match', in: 'header', required: true, schema: { type: 'string', example: '"0"' } };
const json = (schema) => ({ required: true, content: { 'application/json': { schema } } });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const string = { type: 'string' };
const integer = { type: 'integer' };
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const emailPassword = { email: { type: 'string', format: 'email' }, password: { type: 'string', format: 'password' } };
const code = { type: 'string', pattern: '^\\d{6}$' };
const courseFields = {
  ...Object.fromEntries(Object.entries(constraints.text).map(([field, maxLength]) => [field, { ...string, maxLength }])),
  durationHours: { ...integer, minimum: constraints.duration.min, maximum: constraints.duration.max },
  status: { ...string, enum: constraints.statuses },
  startDate: { ...string, nullable: true, example: '2027-03-15' },
};

function operation(tag, summary, { codes = [200], secure = false, body, parameters = [] } = {}) {
  return {
    tags: [tag],
    summary,
    ...(secure ? { security: bearer } : {}),
    ...(body ? { requestBody: body } : {}),
    ...(parameters.length ? { parameters } : {}),
    responses: Object.fromEntries(codes.map((status) => [status, { description: responses[status] }])),
  };
}

const courses = 'Курсы';
const accounts = 'Учётные записи';
const journal = 'Расписание и журнал';

module.exports = {
  openapi: '3.0.3',
  info: { title: 'Семестр · REST API', version: '1.0.0', description: 'Основные маршруты LMS для локальной демонстрации.' },
  servers: [{ url: '../' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      CourseInput: { ...object(courseFields, ['title', 'teacher', 'description', 'durationHours']), additionalProperties: false },
      CoursePatch: { ...object(courseFields, []), minProperties: 1, additionalProperties: false },
      Login: object(emailPassword),
      Email: object({ email: emailPassword.email }),
      Registration: object({ ...emailPassword, code }),
    },
  },
  paths: {
    '/auth/login': { post: operation(accounts, 'Вход и получение JWT', { body: json(ref('Login')), codes: [200, 400, 401] }) },
    '/auth/registration-code': { post: operation(accounts, 'Отправить код подтверждения почты', { body: json(ref('Email')), codes: [202, 400] }) },
    '/auth/register': { post: operation(accounts, 'Зарегистрировать студента', { body: json(ref('Registration')), codes: [201, 400] }) },
    '/auth/recovery-code': { post: operation(accounts, 'Запросить код восстановления', { body: json(ref('Email')), codes: [202, 400] }) },
    '/auth/password-reset': { post: operation(accounts, 'Задать новый пароль по коду', { body: json(ref('Registration')), codes: [200, 400] }) },
    '/academic/teacher-invitations': { post: operation(accounts, 'Отправить приглашение преподавателя', { secure: true, body: json(ref('Email')), codes: [201, 400, 401, 403, 409] }) },
    '/profile': { get: operation(accounts, 'Мой профиль', { secure: true, codes: [200, 401] }) },
    '/courses': {
      get: operation(courses, 'Список курсов', { parameters: [
        { name: 'status', in: 'query', schema: { ...string, enum: constraints.statuses } },
        { name: 'search', in: 'query', schema: { ...string, maxLength: constraints.searchLength } },
      ], codes: [200, 400] }),
      post: operation(courses, 'Создать курс', { secure: true, body: json(ref('CourseInput')), codes: [201, 400, 401, 403] }),
    },
    '/courses/{id}': {
      parameters: [pathId('id')],
      get: {
        ...operation(courses, 'Карточка курса', { codes: [200, 400, 404] }),
        responses: { 200: { description: 'Карточка курса с версией', headers: { ETag: { schema: { ...string, example: '"0"' } } } }, 400: { description: responses[400] }, 404: { description: responses[404] } },
      },
      put: operation(courses, 'Заменить данные курса', { secure: true, parameters: [revision], body: json(ref('CourseInput')), codes: [200, 400, 401, 403, 404, 409, 428] }),
      patch: operation(courses, 'Изменить поля курса', { secure: true, parameters: [revision], body: json(ref('CoursePatch')), codes: [200, 400, 401, 403, 404, 409, 428] }),
      delete: operation(courses, 'Удалить курс без учебной истории', { secure: true, parameters: [revision], codes: [204, 401, 403, 404, 409, 428] }),
    },
    '/academic/groups': {
      get: operation('Справочники', 'Группы и назначения', { secure: true, codes: [200, 401, 403] }),
      post: operation('Справочники', 'Создать учебную группу', { secure: true, body: json(object({ name: { ...string, maxLength: 60 } })), codes: [201, 400, 403, 409] }),
    },
    '/academic/groups/{groupId}': {
      parameters: [pathId('groupId')],
      put: operation('Справочники', 'Обновить группу и назначить старосту', { secure: true, body: json(object({ name: string, leaderId: { ...integer, nullable: true } })), codes: [200, 400, 403, 404, 409] }),
      delete: operation('Справочники', 'Удалить пустую группу', { secure: true, codes: [204, 403, 404, 409] }),
    },
    '/facilities': { get: operation('Справочники', 'Справочник корпусов и аудиторий', { secure: true, codes: [200, 401, 403] }) },
    '/journal/schedule/week': { get: operation(journal, 'Недельное расписание с учётом роли', { secure: true, parameters: [
      { in: 'query', name: 'week', schema: { ...string, format: 'date' } },
    ], codes: [200, 400, 401] }) },
    '/journal/schedule': { get: operation(journal, 'Личное расписание и отметки', { secure: true, codes: [200, 401] }) },
    '/journal/meetings/{meetingId}/records/{studentId}': {
      parameters: [pathId('meetingId'), pathId('studentId')],
      put: operation(journal, 'Сохранить оценку и посещаемость', { secure: true, body: json(object({
        attendance: { ...string, enum: ['present', 'absent', 'late', 'excused'], nullable: true },
        grade: { ...integer, minimum: 1, maximum: 10, nullable: true },
      }, ['attendance'])), codes: [200, 400, 401, 403, 404, 409] }),
    },
    '/journal/requests': {
      get: operation(journal, 'Заявки на пары: свои для преподавателя, все для администратора', { secure: true, codes: [200, 401, 403] }),
      post: operation(journal, 'Отправить заявку на пару', { secure: true, body: json(object({
        groupId: integer, courseId: integer, title: string, startsAt: { ...string, example: '2027-02-15T09:00' },
        durationMinutes: { ...integer, minimum: 5, maximum: 480 }, roomId: integer, comment: { ...string, maxLength: 300 },
      }, ['groupId', 'courseId', 'title', 'startsAt', 'durationMinutes', 'roomId'])), codes: [201, 400, 401, 403, 409] }),
    },
    '/journal/requests/{requestId}/approve': { parameters: [pathId('requestId')],
      post: operation(journal, 'Одобрить заявку и создать пару', { secure: true, codes: [200, 403, 404, 409] }) },
    '/journal/requests/{requestId}/reject': { parameters: [pathId('requestId')],
      post: operation(journal, 'Отклонить заявку с причиной', { secure: true, body: json(object({ note: string })), codes: [200, 400, 403, 404, 409] }) },
    '/journal/requests/{requestId}': { parameters: [pathId('requestId')],
      delete: operation(journal, 'Отозвать свою заявку', { secure: true, codes: [204, 403, 404, 409] }) },
    '/journal/planning/terms/{termId}/holidays': {
      parameters: [pathId('termId')],
      get: operation(journal, 'Праздники семестра из внешнего API Nager.Date', { secure: true, parameters: [
        { in: 'query', name: 'country', schema: { ...string, example: 'BY' } },
      ], codes: [200, 400, 403, 404] }),
      post: operation(journal, 'Добавить выбранные праздники в исключения календаря', { secure: true, body: json(object({
        days: { type: 'array', items: { ...string, format: 'date' } }, country: string,
      }, ['days'])), codes: [201, 400, 403] }),
    },
    '/people/{userId}': { parameters: [pathId('userId')],
      get: operation('Учётные записи', 'Публичная страница человека, успеваемость — по правам', { secure: true, codes: [200, 400, 401, 404] }) },
    '/journal/excel/preview': { post: operation(journal, 'Проверить Excel перед импортом', { secure: true, body: {
      required: true, content: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { ...string, format: 'binary' } } },
    }, codes: [200, 400, 401, 403] }) },
  },
};
