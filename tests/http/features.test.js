const request = require('supertest');

jest.mock('../../server/http/middleware/requestLogger', () => ({
  requestLogger: (_req, _res, next) => next(),
  requireRequestLog: jest.fn((_req, _res, next) => next()),
}));
jest.mock('../../server/features/accounts/sessions', () => ({ readSession: jest.fn() }));

const { readSession } = require('../../server/features/accounts/sessions');
const { publicHolidays, clearHolidayCache } = require('../../server/features/journal/planning/holidays');
const app = require('../../server');

const as = (role) => readSession.mockResolvedValue({ user: { id: 5, role } });

beforeEach(() => {
  readSession.mockReset();
  clearHolidayCache();
});
afterEach(() => jest.restoreAllMocks());

describe('сторонний API праздников (Nager.Date)', () => {
  test('склеивает повторяющиеся даты, сортирует и кэширует ответ', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, status: 200,
      json: async () => [
        { date: '2027-01-02', localName: 'Новы год' },
        { date: '2027-01-01', localName: 'Новы год' },
        { date: '2027-01-07', localName: 'Каляды праваслаўныя' },
        { date: '2027-01-07', localName: 'Каляды праваслаўныя' },
      ],
    });
    const holidays = await publicHolidays(2027, 'BY');
    expect(holidays).toEqual([
      { date: '2027-01-01', name: 'Новы год' },
      { date: '2027-01-02', name: 'Новы год' },
      { date: '2027-01-07', name: 'Каляды праваслаўныя' },
    ]);
    await publicHolidays(2027, 'BY');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://date.nager.at/api/v3/PublicHolidays/2027/BY');
  });

  test('недоступный сервис превращается в понятную ошибку 502', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('timeout'));
    await expect(publicHolidays(2027, 'BY')).rejects.toMatchObject({ status: 502 });
  });

  test('неверный код страны отклоняется без запроса во внешний сервис', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');
    await expect(publicHolidays(2027, 'belarus')).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('импорт праздников доступен только администратору', async () => {
    as('teacher');
    await request(app).get('/journal/planning/terms/1/holidays').auth('t', { type: 'bearer' }).expect(403);
  });
});

describe('бронирование аудиторий преподавателями', () => {
  test('студенту бронирование недоступно', async () => {
    as('student');
    await request(app).get('/journal/requests').auth('t', { type: 'bearer' }).expect(403);
  });

  test('бронь без группы и курса отклоняется до обращения к базе', async () => {
    as('teacher');
    await request(app).post('/journal/requests').auth('t', { type: 'bearer' })
      .send({ title: 'Консультация' }).expect(400, { error: 'Выберите группу и курс' });
  });

  test('бронь в прошлом отклоняется', async () => {
    as('teacher');
    await request(app).post('/journal/requests').auth('t', { type: 'bearer' }).send({
      groupId: 1, courseId: 1, roomId: 1, title: 'Консультация', startsAt: '2020-02-03T09:00', durationMinutes: 90,
    }).expect(400, { error: 'Выберите время в будущем' });
  });

  test('бронь отменяется только по корректному номеру', async () => {
    as('teacher');
    await request(app).delete('/journal/requests/abc').auth('t', { type: 'bearer' }).expect(400, { error: 'Некорректный номер брони' });
  });
});

describe('доступ к аудиториям и страницам людей', () => {
  test('преподаватель проходит в поиск свободных аудиторий, студент — нет', async () => {
    as('teacher');
    await request(app).get('/facilities/find-free').auth('t', { type: 'bearer' })
      .expect(400, { error: 'Проверьте начало и длительность пары' });
    as('student');
    await request(app).get('/facilities/find-free').auth('t', { type: 'bearer' }).expect(403);
  });

  test('изменять справочник аудиторий преподаватель не может', async () => {
    as('teacher');
    await request(app).post('/facilities/buildings').auth('t', { type: 'bearer' }).send({ name: 'Корпус 9' }).expect(403);
  });

  test('страница человека требует входа и проверяет идентификатор', async () => {
    await request(app).get('/people/1').expect(401);
    as('student');
    await request(app).get('/people/abc').auth('t', { type: 'bearer' }).expect(400, { error: 'Некорректный номер пользователя' });
  });
});

describe('ведомость группы по предмету', () => {
  test('студенту и старосте ведомость недоступна', async () => {
    as('student');
    await request(app).get('/journal/gradebook').auth('t', { type: 'bearer' })
      .expect(403, { error: 'Ведомость доступна преподавателю и администратору' });
  });

  test('без входа ведомость не открывается', async () => {
    await request(app).get('/journal/gradebook').expect(401);
  });

  test('некорректные группа и курс отклоняются до обращения к базе', async () => {
    as('teacher');
    await request(app).get('/journal/gradebook?groupId=abc&courseId=1').auth('t', { type: 'bearer' })
      .expect(400, { error: 'Выберите группу и курс' });
  });
});
