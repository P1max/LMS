const { test, expect } = require('@playwright/test');
const { api, setupSchedule, login, monday, tuesday, at } = require('./fixtures');

const weekPath = '/journal/schedule/week?week=' + monday;
let data;

async function scheduleMail() {
  const response = await fetch(process.env.E2E_MAIL_ORIGIN + '/api/v1/messages');
  expect(response.ok).toBe(true);
  const { messages } = await response.json();
  return (messages || []).filter(({ Subject }) => Subject === 'Семестр · Перенос занятия');
}

async function mailBody(id) {
  const response = await fetch(process.env.E2E_MAIL_ORIGIN + '/view/' + id + '.txt');
  expect(response.ok).toBe(true);
  return response.text();
}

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
  await adminApi('PUT', `/academic/groups/${data.group.id}`, {
    name: data.group.name, leaderId: firstStudent.user.id,
  });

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
  expect(await scheduleMail()).toHaveLength(0);

  await card.click();
  await next.fill(at('10:20', tuesday));
  await check.click();
  await confirm.click();
  await expect(target.getByRole('button', { name: /Структуры данных, 10:20/ })).toBeVisible();
  const records = await api(request, teacher.token)('GET', meetingPath + '/records');
  expect(records.records[0].grade).toBe(9);
  expect(records.meeting).toMatchObject({ roomId: data.room.id, durationMinutes: 90, subgroup: 1 });
  await expect.poll(scheduleMail).toHaveLength(1);
  const [message] = await scheduleMail();
  expect(message.To.map(({ Address }) => Address)).toEqual([firstStudent.user.email]);
  const body = await mailBody(message.ID);
  expect(body).toContain('Было: 01.03.2027, 09:00, Главный корпус / 302 · подгруппа 1');
  expect(body).toContain('Стало: 02.03.2027, 10:20, Главный корпус / 302 · подгруппа 1');
  await page.screenshot({ path: testInfo.outputPath('schedule-desktop.png') });
});

test('администратор на телефоне работает с группой, журналом и серией занятий', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, data.credentials.email, data.credentials.password);
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto('/academic');
  const groupSearch = page.getByLabel('Поиск группы');
  await groupSearch.fill('другой факультет');
  await expect(page.getByText('Группы не найдены.')).toBeVisible();
  await groupSearch.fill('ис-21');
  const group = page.locator('.group-editor > summary').filter({ hasText: 'ИС-21' });
  await expect(group).toBeVisible();
  await fits();
  await page.screenshot({ path: testInfo.outputPath('groups-mobile.png') });
  await group.click();
  await expect(page.getByLabel('Название группы')).toHaveValue('ИС-21');
  await page.getByLabel('Староста').selectOption(String(data.firstStudent.user.id));
  await page.getByRole('button', { name: 'Сохранить группу' }).click();
  await expect(page.getByText('Группа обновлена', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Староста')).toHaveValue(String(data.firstStudent.user.id));

  await page.goto('/journal');
  await expect(page.getByRole('heading', { name: 'Журнал занятий', exact: true })).toBeVisible();
  await page.getByLabel('Поиск занятия').fill('структуры данных');
  await expect(page.getByRole('link', { name: 'Открыть журнал', exact: true })).toHaveCount(1);
  await fits();
  await page.screenshot({ path: testInfo.outputPath('journal-mobile.png') });
  await page.getByRole('link', { name: 'Открыть журнал', exact: true }).click();
  await page.getByLabel('Оценка', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByText('Отметка сохранена')).toBeVisible();
  await expect(page.getByText(/Оценка: (9|—) → 8/)).toBeVisible();
  await fits();

  await page.goto('/planning');
  await page.getByRole('button', { name: 'Новый семестр' }).click();
  await page.getByLabel('Название семестра').fill('Весенний семестр');
  await page.getByLabel('Первый день').fill('2027-04-05');
  await page.getByLabel('Последний день').fill('2027-05-31');
  await page.getByRole('button', { name: 'Добавить семестр', exact: true }).click();
  await expect(page.getByText('Семестр сохранён')).toBeVisible();
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: testInfo.outputPath('planning-overview-mobile.png') });
  await page.getByRole('link', { name: 'Новая серия', exact: true }).click();
  await page.getByLabel('Название серии').fill('Практикум ИС-21');
  await page.getByLabel('Группа серии').selectOption(String(data.group.id));
  await page.getByLabel('Тема пары').fill('Практика по алгоритмам');
  await page.getByLabel('Курс правила').selectOption(String(data.course.id));
  await page.getByLabel('Аудитория правила').selectOption(String(data.room.id));
  await page.getByLabel('Начало первой пары').fill('2027-04-05T11:00');
  await page.getByLabel('Повторять по дату').fill('2027-04-12');
  await page.getByRole('button', { name: 'Проверить даты' }).click();
  const preview = page.getByRole('region', { name: 'Даты серии' });
  await expect(preview.getByText('Добавится 2')).toBeVisible();
  await fits();
  await preview.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('planning-mobile.png') });
  await preview.getByRole('button', { name: 'Сохранить серию' }).click();
  await expect(page.getByText('Сохранено пар: 2')).toBeVisible();
  await page.getByRole('link', { name: 'Сохранённые серии' }).click();
  await expect(page.getByText('Практикум ИС-21')).toBeVisible();
});

test('основные разделы помещаются на экране шириной 320 пикселей', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await login(page, data.credentials.email, data.credentials.password);
  for (const [path, title] of [
    ['/catalog', 'Каталог курсов'],
    ['/courses/' + data.course.id, 'Алгоритмы'],
    ['/materials', 'Материалы групп'],
    ['/discussions', 'Обсуждения'],
    ['/facilities', 'Аудитории'],
    ['/manage', 'Управление курсами'],
    ['/profile', 'Мой профиль'],
    ['/academic', 'Группы и доступ'],
    ['/journal', 'Журнал занятий'],
    ['/planning', 'Планирование семестра'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
  }
});

test('смена аудитории через журнал отправляет старосте одно письмо', async ({ request }) => {
  const admin = api(request, data.adminToken);
  await admin('PUT', `/academic/groups/${data.group.id}`, {
    name: data.group.name, leaderId: data.firstStudent.user.id,
  });
  const path = `/journal/meetings/${data.general.id}`;
  const { title, startsAt, durationMinutes, subgroup } = await admin('GET', path);
  const before = new Set((await scheduleMail()).map(({ ID }) => ID));
  const changes = { title, startsAt, durationMinutes, subgroup, roomId: data.otherRoom.id };

  await admin('PUT', path, changes);
  await admin('PUT', path, changes);
  const newMessages = async () => (await scheduleMail()).filter(({ ID }) => !before.has(ID));
  await expect.poll(newMessages).toHaveLength(1);
  const [message] = await newMessages();
  expect(message.To.map(({ Address }) => Address)).toEqual([data.firstStudent.user.email]);
  const body = await mailBody(message.ID);
  expect(body).toContain('Было: 01.03.2027, 12:00, Главный корпус / 302');
  expect(body).toContain('Стало: 01.03.2027, 12:00, Главный корпус / 417');
});
