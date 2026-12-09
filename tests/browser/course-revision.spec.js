const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const { api, createStudent, login } = require('./fixtures');

test('редактор курса показывает конфликт двух правок и сохраняет выбранное значение', async ({ page, request }) => {
  const credentials = { email: process.env.LMS_ADMIN_EMAIL, password: process.env.LMS_ADMIN_PASSWORD };
  const { token } = await api(request)('POST', '/auth/login', credentials);
  const admin = api(request, token);
  const course = await admin('POST', '/courses', {
    title: 'Курс с проверкой версии', description: 'Первое описание', teacher: 'Кафедра ИС', durationHours: 24,
  }, 201);
  const url = `/courses/${course.id}`;
  const original = { 'If-Match': `"${course.version}"` };
  await admin('PATCH', url, { description: 'Изменение' }, 428);
  await admin('PATCH', url, { unsupported: true }, 400, original);

  await login(page, credentials.email, credentials.password);
  await page.goto('/manage');
  await page.getByRole('article').filter({ hasText: course.title }).getByRole('button', { name: 'Изменить' }).click();
  await page.getByLabel('Описание').fill('Описание из формы');
  await page.getByLabel('Преподаватель').fill('Учебный отдел');

  await admin('PATCH', url, { description: 'Описание из другой сессии', durationHours: 38 }, 200, original);
  await admin('DELETE', url, undefined, 409, original);
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  const conflict = page.getByRole('region', { name: 'Курс изменился во время редактирования' });
  await expect(conflict.getByRole('group', { name: 'Описание' })).toBeVisible();
  await expect(conflict.getByRole('group', { name: 'Часы' })).toHaveCount(0);
  await conflict.getByRole('radio', { name: 'Ваше — Описание из формы' }).check();
  await conflict.getByRole('button', { name: 'Применить выбранные значения' }).click();
  await expect(page.getByLabel('Часы')).toHaveValue('38');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Курс обновлён.' })).toBeVisible();
  expect(await admin('GET', url)).toMatchObject({
    durationHours: 38, teacher: 'Учебный отдел', description: 'Описание из формы',
  });
});

test('Swagger открывается на сайте и показывает заголовок версии для курсов', async ({ page, request }) => {
  const spec = await request.get('/api/docs/openapi.json');
  expect(spec.ok()).toBe(true);
  const { paths } = await spec.json();
  expect(paths['/courses/{id}'].patch.parameters).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'If-Match', required: true }),
  ]));
  await page.goto('/api/docs/');
  await expect(page.getByRole('heading', { name: /Семестр · REST API/ })).toBeVisible();
});

test('избранное синхронизируется между каталогом и программой и восстанавливается после перезагрузки', async ({ page, request }) => {
  const email = `favorites-${randomUUID()}@semester.test`;
  await createStudent(api(request), email);
  await login(page, email);
  await page.getByRole('link', { name: 'Каталог', exact: true }).click();
  await page.getByRole('button', { name: 'В избранное · Web Development Basics' }).click();
  await page.getByRole('checkbox', { name: 'Только избранное' }).check();
  const link = page.getByRole('link', { name: 'Web Development Basics' });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole('button', { name: 'Убрать из избранного · Web Development Basics' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Убрать из избранного · Web Development Basics' }).click();
  await page.getByRole('link', { name: 'Каталог курсов', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Только избранное' }).check();
  await expect(page.getByText('Добавьте курс в избранное, чтобы видеть его здесь.')).toBeVisible();
});
