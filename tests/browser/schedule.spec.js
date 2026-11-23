const { test, expect } = require('@playwright/test');
const { api, setupSchedule, login, monday, tuesday, at } = require('./fixtures');

const weekPath = '/journal/schedule/week?week=' + monday;
let data;

test.beforeAll(async ({ request }) => {
  data = await setupSchedule(request);
});

test('Compose поднимает PostgreSQL, MongoDB и Redis, а студент видит свою подгруппу', async ({ page, request }, testInfo) => {
  const health = await api(request)('GET', '/health');
  expect(health.databases).toEqual({ postgres: 'connected', redis: 'connected', mongo: 'connected' });
  const student = api(request, data.secondStudent.token);
  const list = (await student('GET', weekPath)).meetings;
  expect(list.map(({ id }) => id)).toEqual(expect.arrayContaining([data.parallel.id, data.general.id]));
  expect(list.map(({ id }) => id)).not.toContain(data.primary.id);
  await student('POST', `/journal/meetings/${data.primary.id}/move/preview`, { startsAt: at('11:00') }, 403);
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, data.secondStudent.user.email);
  await expect(page.getByRole('heading', { name: 'Личный кабинет' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Открыть неделю' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('student-mobile.png') });
  await page.goto('/schedule/week?week=' + monday);
  const grid = page.getByRole('region', { name: 'Недельная сетка расписания' });
  const ownMeeting = grid.getByRole('button', { name: /Дисперсия и выборка/ });
  await expect(ownMeeting).toHaveAttribute('draggable', 'false');
  await expect(grid.getByRole('button', { name: /Структуры данных/ })).toHaveCount(0);
  expect(await grid.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('schedule-mobile.png') });
  await ownMeeting.click();
  await expect(page.getByRole('dialog').getByText('Перенос пары', { exact: true })).toHaveCount(0);
});

test('фильтры группы, аудитории и преподавателя сохраняются при смене недели', async ({ page }) => {
  await login(page, data.credentials.email, data.credentials.password);
  await page.goto('/schedule/week?week=' + monday);
  const group = page.getByLabel('Группа', { exact: true });
  const teacher = page.getByLabel('Преподаватель', { exact: true });
  const room = page.getByLabel('Аудитория', { exact: true });
  const card = page.getByRole('button', { name: /Структуры данных/ });
  await expect(card).toBeVisible();
  await group.selectOption(String(data.group.id));
  await page.getByLabel('Подгруппа', { exact: true }).selectOption('1');
  await expect(page.getByRole('button', { name: /Дисперсия и выборка/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Разбор алгоритмов/ })).toBeVisible();
  await room.selectOption(String(data.otherRoom.id));
  await expect(card).toHaveCount(0);
  await room.selectOption('');
  await teacher.selectOption(String(data.teacher.user.id));
  await page.getByRole('button', { name: 'Следующая неделя' }).click();
  await expect(page.getByRole('region', { name: 'Недельная сетка расписания' }).getByText('8 мар.', { exact: true })).toBeVisible();
  await expect(group).toHaveValue(String(data.group.id));
  await expect(teacher).toHaveValue(String(data.teacher.user.id));
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: 'Предыдущая неделя' }).click();
  await expect(card).toBeVisible();
});

test('перенос требует подтверждения и повторно проверяет конфликт, записи журнала сохраняются', async ({ page, request }, testInfo) => {
  const { primary, firstStudent, teacher } = data;
  const adminApi = api(request, data.adminToken);
  const meetingPath = '/journal/meetings/' + primary.id;
  const move = meetingPath + '/move';
  const current = '2027-03-01T06:00:00.000Z';

  await api(request, teacher.token)('PUT', meetingPath + '/records/' + firstStudent.user.id, { attendance: 'present', grade: 9 });
  const preview = await adminApi('POST', move + '/preview', { startsAt: at('10:00', tuesday) });
  await adminApi('PUT', move, { startsAt: preview.startsAt }, 400);
  const conflict = await adminApi('POST', '/journal/meetings', {
    title: 'Добавлено после проверки', startsAt: at('10:00', tuesday), groupId: data.group.id,
    courseId: data.course.id, roomId: data.room.id, durationMinutes: 90, subgroup: 1,
  }, 201);
  await adminApi('PUT', move, { startsAt: preview.startsAt, preview: preview.preview }, 409);
  await adminApi('PUT', `/journal/meetings/${conflict.id}/cancellation`, { cancelled: true });

  await login(page, data.credentials.email, data.credentials.password);
  await page.goto('/schedule/week?week=' + monday);
  const grid = page.getByRole('region', { name: 'Недельная сетка расписания' });
  const card = grid.getByRole('button', { name: /Структуры данных/ });
  const target = grid.getByRole('region', { name: '2 марта 2027 г.' });
  const dialog = page.getByRole('dialog');
  const next = dialog.getByLabel(/Новое начало/);
  const check = dialog.getByRole('button', { name: 'Проверить перенос' });
  const confirm = dialog.getByRole('button', { name: 'Подтвердить перенос' });
  await card.click();
  await next.fill(at('12:15'));
  await check.click();
  await expect(dialog.getByRole('alert')).toContainText('Разбор алгоритмов');
  await expect(confirm).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await card.dragTo(target, { sourcePosition: { x: 30, y: 12 }, targetPosition: { x: 80, y: 174 } });
  await expect(next).toHaveValue(at('10:00', tuesday));
  await check.click();
  await expect(confirm).toBeVisible();
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
  expect((await adminApi('GET', meetingPath)).startsAt).toBe(current);

  await card.click();
  await next.fill(at('10:20', tuesday));
  await check.click();
  await confirm.click();
  await expect(target.getByRole('button', { name: /Структуры данных, 10:20/ })).toBeVisible();
  const records = await api(request, teacher.token)('GET', meetingPath + '/records');
  expect(records.records[0].grade).toBe(9);
  expect(records.meeting).toMatchObject({ roomId: data.room.id, durationMinutes: 90, subgroup: 1 });
  await page.screenshot({ path: testInfo.outputPath('schedule-desktop.png') });
});
