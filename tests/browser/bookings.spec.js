const { test, expect } = require('@playwright/test');
const { api, setupSchedule, login } = require('./fixtures');

test('преподаватель сам бронирует аудиторию, повторная бронь того же времени получает конфликт', async ({ page, request }) => {
  const data = await setupSchedule(request, { withMeetings: false });
  const admin = api(request, data.adminToken);
  const building = await admin('POST', '/facilities/buildings', { name: `Корпус брони ${data.group.id}` }, 201);
  const room = await admin('POST', '/facilities/rooms', { buildingId: building.id, number: '501', capacity: 30 }, 201);
  const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

  await login(page, data.teacher.user.email);
  await page.getByRole('navigation', { name: 'Главное меню' }).getByRole('link', { name: 'Бронирование' }).click();
  const form = page.locator('.request-form');
  await form.getByLabel('Тема пары').fill('Консультация перед экзаменом');
  await form.getByLabel(/^Начало/).fill(`${day}T15:35`);
  await form.getByLabel('Аудитория').selectOption(String(room.id));
  await form.getByRole('button', { name: 'Забронировать' }).click();
  await expect(form.getByRole('status')).toContainText('Пара поставлена в расписание');
  await expect(page.locator('.request-card').filter({ hasText: 'Консультация перед экзаменом' })).toContainText('Забронировано');

  // Кто первый, того и время: та же аудитория в то же время уже занята.
  const session = await api(request)('POST', '/auth/login', { email: data.teacher.user.email, password: 'Semester-student-test-82' });
  const teacherApi = api(request, session.token);
  await teacherApi('POST', '/journal/requests', {
    groupId: data.group.id, courseId: data.course.id, title: 'Вторая попытка', startsAt: `${day}T15:35`,
    durationMinutes: 90, roomId: room.id,
  }, 409);
});
