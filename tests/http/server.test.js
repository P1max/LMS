const request = require('supertest');

jest.mock('../../server/http/middleware/requestLogger', () => ({
  requestLogger: (_req, _res, next) => next(),
  requireRequestLog: jest.fn((_req, _res, next) => next()),
}));
jest.mock('../../server/features/accounts/sessions', () => ({ readSession: jest.fn() }));

const { readSession } = require('../../server/features/accounts/sessions');
const { Course, sequelize } = require('../../db/postgres/models');
const app = require('../../server');

beforeEach(() => readSession.mockReset());

test('неизвестный путь возвращает JSON с кодом 404', async () => {
  await request(app).get('/missing-path').expect('Content-Type', /json/).expect(404, { error: 'Route not found' });
});

test('некорректный JSON получает 400', async () => {
  await request(app).post('/auth/login').type('json').send('{').expect(400, { error: 'Invalid JSON in request body' });
});

test('тело запроса больше 100 КБ получает 413', async () => {
  await request(app).post('/auth/login').send({ email: 'a'.repeat(102401) }).expect(413, { error: 'Размер запроса превышает 100 КБ' });
});

test('расписание требует JWT', async () => {
  await request(app).get('/journal/schedule/week').expect(401);
});

test('студенту запрещён предпросмотр переноса даже при действующей сессии', async () => {
  readSession.mockResolvedValue({ user: { id: 3, role: 'student' } });
  await request(app).post('/journal/meetings/1/move/preview').auth('test-session', { type: 'bearer' })
    .send({ startsAt: '2027-03-03T10:00' }).expect(403);
});

test('маршрут расписания валидирует дату', async () => {
  readSession.mockResolvedValue({ user: { id: 1, role: 'admin' } });
  await request(app).get('/journal/schedule/week?week=2027-02-30').auth('test-session', { type: 'bearer' })
    .expect(400, { error: 'Проверьте календарную дату' });
});

test('health возвращает 503 при отказе PostgreSQL', async () => {
  jest.spyOn(sequelize, 'authenticate').mockRejectedValue(new Error('Connection refused'));
  await request(app).get('/health').expect(503, { status: 'degraded', error: 'PostgreSQL is unavailable' });
});

test('REST возвращает опубликованный курс и его идентификатор', async () => {
  const course = { id: 7, title: 'Алгоритмы', status: 'published' };
  const find = jest.spyOn(Course, 'findAll').mockResolvedValue([course]);
  await request(app).get('/courses?status=published').expect(200, { count: 1, data: [course] });
  expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'published' } }));
});

test('REST отклоняет пустое название курса до сохранения', async () => {
  readSession.mockResolvedValue({ user: { id: 1, role: 'admin' } });
  const create = jest.spyOn(Course, 'create').mockResolvedValue({});
  await request(app).post('/courses').auth('test-session', { type: 'bearer' })
    .send({ title: '   ', description: 'Учебный курс', teacher: 'Преподаватель', durationHours: 36 }).expect(400);
  expect(create).not.toHaveBeenCalled();
});

test('EJS выводит название курса как текст', async () => {
  jest.spyOn(Course, 'findAll').mockResolvedValue([{
    title: '<Курс>', teacher: 'Кафедра ИС', description: 'Программа курса', durationHours: 36,
  }]);
  const response = await request(app).get('/catalog/print').expect('Content-Type', /html/).expect(200);
  expect(response.text).toContain('&lt;Курс&gt;');
  expect(response.text).toContain('Каталог курсов');
});

test('Helmet задаёт защитные заголовки и скрывает серверный фреймворк', async () => {
  const response = await request(app).get('/');
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['x-frame-options']).toBe('DENY');
  expect(response.headers['content-security-policy']).toContain("script-src 'self'");
  expect(response.headers['x-powered-by']).toBeUndefined();
});

test('изменения с чужого Origin отклоняются, разрешённый preflight проходит', async () => {
  const blocked = await request(app).post('/auth/login').set('Origin', 'https://unrelated.example').send({}).expect(403);
  expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  const allowed = await request(app).options('/auth/login')
    .set('Origin', 'http://localhost:5173').set('Access-Control-Request-Method', 'POST').expect(204);
  expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
});

test('при отказе журнала версия каталога для печати показывает HTML-ошибку', async () => {
  const { requireRequestLog } = require('../../server/http/middleware/requestLogger');
  requireRequestLog.mockImplementationOnce((_req, _res, next) => next(Object.assign(new Error('internal details'), {
    code: 'REQUEST_LOG_UNAVAILABLE',
  })));
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const response = await request(app).get('/catalog/print').set('Accept', 'text/html').expect(500);
    expect(response.text).toContain('Журнал запросов недоступен');
    expect(response.text).not.toContain('internal details');
  } finally {
    consoleError.mockRestore();
  }
});
