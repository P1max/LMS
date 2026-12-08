const { expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');

const password = 'Semester-student-test-82';
const monday = '2027-03-01';
const tuesday = '2027-03-02';
const at = (time, day = monday) => `${day}T${time}`;

function api(request, token) {
  return async (method, path, data, status = 200) => {
    const response = await request.fetch('/api' + path, {
      method, data, headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const result = response.status() === 204 ? {} : await response.json();
    expect(response.status(), `${method} ${path}: ${JSON.stringify(result)}`).toBe(status);
    return result.data ?? result;
  };
}

async function createStudent(publicApi, email) {
  await publicApi('POST', '/auth/registration-code', { email }, 202);
  const mailbox = process.env.E2E_MAIL_ORIGIN;
  let code;
  await expect.poll(async () => {
    const { messages } = await fetch(mailbox + '/api/v1/messages').then((response) => response.json());
    const mail = messages?.find((message) => message.To.some(({ Address }) => Address === email));
    if (!mail) return undefined;
    const text = await fetch(mailbox + '/view/' + mail.ID + '.txt').then((response) => response.text());
    code = text.match(/Код подтверждения: (\d{6})/)?.[1];
    return code;
  }).toMatch(/^\d{6}$/);
  await publicApi('POST', '/auth/register', { email, password, code }, 201);
  return publicApi('POST', '/auth/login', { email, password });
}

async function setupSchedule(request, { withMeetings = true } = {}) {
  const publicApi = api(request);
  const credentials = { email: process.env.LMS_ADMIN_EMAIL, password: process.env.LMS_ADMIN_PASSWORD };
  const admin = await publicApi('POST', '/auth/login', credentials);
  const adminApi = api(request, admin.token);
  const suffix = randomUUID().slice(0, 8);
  const [teacher, secondTeacher, firstStudent, secondStudent] = await Promise.all(
    ['teacher', 'teacher-two', 'student', 'student-two'].map((name) => createStudent(publicApi, name + '-' + suffix + '@semester.test')),
  );
  const group = await adminApi('POST', '/academic/groups', { name: withMeetings ? 'ИС-21' : 'Дискуссии-' + suffix }, 201);
  await Promise.all([
    adminApi('PUT', '/academic/users/' + teacher.user.id, { role: 'teacher', groupId: null }),
    adminApi('PUT', '/academic/users/' + secondTeacher.user.id, { role: 'teacher', groupId: null }),
    adminApi('PUT', '/academic/users/' + firstStudent.user.id, { role: 'student', groupId: group.id, subgroup: 1 }),
    adminApi('PUT', '/academic/users/' + secondStudent.user.id, { role: 'student', groupId: group.id, subgroup: 2 }),
  ]);

  const makeCourse = (title) => adminApi('POST', '/courses', {
    title, teacher: 'Кафедра ИС', description: 'Материалы курса и практические занятия', durationHours: 36, status: 'published',
  }, 201);
  const [course, otherCourse] = await Promise.all([makeCourse('Алгоритмы'), makeCourse('Статистика')]);
  await Promise.all([
    adminApi('PUT', `/academic/groups/${group.id}/assignments/${course.id}`, { teacherId: teacher.user.id }),
    adminApi('PUT', `/academic/groups/${group.id}/assignments/${otherCourse.id}`, { teacherId: secondTeacher.user.id }),
  ]);
  if (!withMeetings) return { group, course, firstStudent, secondStudent };

  const building = await adminApi('POST', '/facilities/buildings', { name: 'Главный корпус' }, 201);
  const makeRoom = (number) => adminApi('POST', '/facilities/rooms', { buildingId: building.id, number, capacity: 30 }, 201);
  const [room, otherRoom] = await Promise.all([makeRoom('302'), makeRoom('417')]);
  const create = (title, startsAt, options = {}) => adminApi('POST', '/journal/meetings', {
    title, startsAt, groupId: group.id, courseId: course.id, roomId: room.id, durationMinutes: 90, subgroup: 1, ...options,
  }, 201);
  const primary = await create('Структуры данных', at('09:00'));
  const parallel = await create('Дисперсия и выборка', at('09:00'), { subgroup: 2, roomId: otherRoom.id, courseId: otherCourse.id });
  const general = await create('Разбор алгоритмов', at('12:00'), { subgroup: null });
  await create('Лабораторная по деревьям', at('11:00', '2027-03-04'));
  await create('Линейная регрессия', at('10:00', '2027-03-05'), { subgroup: 2, roomId: otherRoom.id, courseId: otherCourse.id });
  const teacherSession = await publicApi('POST', '/auth/login', { email: teacher.user.email, password });
  return { adminToken: admin.token, credentials, group, course, room, otherRoom, teacher: teacherSession, firstStudent, secondStudent, primary, parallel, general };
}

async function login(page, email, secret = password) {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль').fill(secret);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Неделя', exact: true })).toBeVisible();
}

module.exports = { api, createStudent, setupSchedule, login, monday, tuesday, at };
