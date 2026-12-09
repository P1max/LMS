const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const { api, createStudent, login } = require('./fixtures');

test('CRUD курсов, групп и аудиторий сохраняет связанные учебные данные', async ({ page, request }) => {
  const credentials = { email: process.env.LMS_ADMIN_EMAIL, password: process.env.LMS_ADMIN_PASSWORD };
  const publicApi = api(request);
  const admin = api(request, (await publicApi('POST', '/auth/login', credentials)).token);
  const student = await createStudent(publicApi, `crud-${randomUUID()}@semester.test`);
  const studentApi = api(request, student.token);

  const courseData = {
    title: 'Курс для проверки CRUD', teacher: 'Кафедра ИС', description: 'Учебный курс для проверки CRUD',
    durationHours: 24, status: 'draft',
  };
  const course = await admin('POST', '/courses', courseData, 201);
  const coursePath = `/courses/${course.id}`;
  const updated = await admin('PUT', coursePath, { ...courseData, durationHours: 36 }, 200, { 'If-Match': `"${course.version}"` });
  expect(await admin('GET', coursePath)).toMatchObject({ durationHours: 36 });
  await studentApi('DELETE', coursePath, undefined, 403);
  await admin('DELETE', coursePath, undefined, 204, { 'If-Match': `"${updated.version}"` });
  await admin('GET', coursePath, undefined, 404);

  const group = await admin('POST', '/academic/groups', { name: 'Группа CRUD' }, 201);
  const groupPath = `/academic/groups/${group.id}`;
  const groupName = 'Группа CRUD после правки';
  await admin('PUT', groupPath, { name: groupName, leaderId: null });
  await admin('POST', '/academic/groups', { name: 'Другая группа CRUD' }, 201);
  await admin('PUT', `/academic/users/${student.user.id}`, { role: 'student', groupId: group.id });
  await studentApi('DELETE', groupPath, undefined, 403);
  await admin('DELETE', groupPath, undefined, 409);

  await login(page, credentials.email, credentials.password);
  await page.goto('/academic');
  await page.getByText('Добавить студентов списком', { exact: true }).click();
  const rosterGroup = page.getByLabel('Группа для списка');
  await rosterGroup.selectOption(String(group.id));
  const groupSummary = page.locator('summary').getByText(groupName, { exact: true });
  await groupSummary.click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить группу' }).click();
  await expect(page.getByRole('alert')).toContainText('У группы есть студенты');
  await admin('PUT', `/academic/users/${student.user.id}`, { role: 'student', groupId: null });
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить группу' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Группа удалена' })).toBeVisible();
  await expect(groupSummary).toHaveCount(0);
  await expect(rosterGroup).toHaveValue('');

  const building = await admin('POST', '/facilities/buildings', { name: 'Корпус CRUD' }, 201);
  const roomFields = { buildingId: building.id, number: '701', capacity: 30 };
  const room = await admin('POST', '/facilities/rooms', roomFields, 201);
  const reserved = await admin('POST', '/facilities/rooms', { ...roomFields, number: '799' }, 201);
  const roomPath = `/facilities/rooms/${room.id}`;
  const reservedPath = `/facilities/rooms/${reserved.id}`;
  await admin('PUT', roomPath, { ...roomFields, number: '702', capacity: 24 });
  await admin('POST', reservedPath + '/closures', {
    startsAt: '2027-06-03T09:00', endsAt: '2027-06-03T11:00', reason: 'Обслуживание',
  }, 201);
  await studentApi('DELETE', roomPath, undefined, 403);
  await admin('DELETE', reservedPath, undefined, 409);

  await page.goto('/facilities');
  const roomButton = page.getByRole('button', { name: /Корпус CRUD \/ 702/ });
  await expect(roomButton).toContainText('Мест: 24');
  await roomButton.click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Удалить аудиторию' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Аудитория удалена' })).toBeVisible();
  await expect(roomButton).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Корпус CRUD \/ 799/ })).toBeVisible();
});
