const { test, expect } = require('@playwright/test');
const { randomBytes, randomUUID } = require('node:crypto');
const { api, login, readMail, verificationCode } = require('./fixtures');

test('первый вход подтверждает почту созданного админом аккаунта, восстановление пароля завершает старую сессию', async ({ page, request }) => {
  const email = `access-${randomUUID()}@semester.test`;
  const password = randomBytes(12).toString('hex');
  const replacement = randomBytes(12).toString('hex');
  const publicApi = api(request);
  // Без аккаунта от деканата задать пароль нельзя: код на такой адрес не отправляется.
  await publicApi('POST', '/auth/register', { email, password, code: '123456' }, 400);
  const admin = await publicApi('POST', '/auth/login', { email: process.env.LMS_ADMIN_EMAIL, password: process.env.LMS_ADMIN_PASSWORD });
  await api(request, admin.token)('POST', '/academic/users', { email, displayName: 'Первокурсник' }, 201);

  await page.goto('/login');
  await page.getByRole('link', { name: 'Первый вход' }).click();
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByRole('button', { name: 'Получить код' }).click();

  const code = await verificationCode(email, 'Код регистрации в Семестре');
  await page.getByLabel('Код из письма').fill(code === '000000' ? '000001' : '000000');
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Задать пароль и войти' }).click();
  await expect(page.getByRole('alert')).toContainText('Код неверен');

  await page.getByLabel('Код из письма').fill(code);
  await page.getByRole('button', { name: 'Задать пароль и войти' }).click();
  await expect(page.getByRole('heading', { name: 'Личный кабинет' })).toBeVisible();
  const session = await publicApi('POST', '/auth/login', { email, password });
  const oldSession = api(request, session.token);
  expect(await oldSession('GET', '/profile')).toMatchObject({ email, role: 'student' });

  await page.getByRole('button', { name: 'Выйти' }).click();
  await page.getByRole('banner').getByRole('link', { name: 'Войти' }).click();
  await page.getByRole('link', { name: 'Забыли пароль?' }).click();
  await expect(page.getByRole('heading', { name: 'Восстановление доступа' })).toBeVisible();
  const recoveryEmail = page.getByLabel('Электронная почта');
  await recoveryEmail.fill(email);
  await expect(recoveryEmail).toHaveValue(email);
  await page.getByRole('button', { name: 'Получить код' }).click();
  await expect(page.getByLabel('Код из письма')).toBeVisible();
  const reset = { email, password: replacement, code: await verificationCode(email, 'Код восстановления доступа к Семестру') };
  await page.getByLabel('Код из письма').fill(reset.code);
  await page.getByLabel('Новый пароль').fill(replacement);
  await page.getByRole('button', { name: 'Сохранить новый пароль' }).click();
  await expect(page.getByRole('status')).toContainText('Пароль обновлён');

  await oldSession('GET', '/profile', undefined, 401);
  await publicApi('POST', '/auth/login', { email, password }, 401);
  await publicApi('POST', '/auth/password-reset', reset, 400);
  await login(page, email, replacement);
  await expect(page.getByRole('heading', { name: 'Мой профиль' })).toBeVisible();
});

test('приглашение преподавателя приходит на почту и принимается один раз', async ({ browser, page, request }) => {
  const email = `invited-${randomUUID()}@semester.test`;
  const password = randomBytes(12).toString('hex');
  await login(page, process.env.LMS_ADMIN_EMAIL, process.env.LMS_ADMIN_PASSWORD);
  await page.goto('/academic');
  await page.getByText('Пригласить преподавателя', { exact: true }).click();
  await page.getByLabel('Почта преподавателя').fill(email);
  await page.getByRole('button', { name: 'Отправить приглашение' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Приглашение отправлено' })).toBeVisible();

  const text = await readMail(email, 'Приглашение преподавателя в Семестр');
  const secret = text.match(/\/accept-invitation#([a-zA-Z0-9_-]{43})/)?.[1];
  expect(secret).toBeDefined();
  const invite = await browser.newPage({ baseURL: process.env.E2E_ORIGIN });
  try {
    await invite.goto('/accept-invitation#' + secret);
    await invite.getByLabel('Новый пароль').fill(password);
    await invite.getByLabel('Повторите пароль').fill(password);
    await invite.getByRole('button', { name: 'Принять приглашение' }).click();
    await expect(invite.getByRole('status')).toContainText('Аккаунт преподавателя готов');
    await login(invite, email, password);
    await expect(invite.getByRole('navigation', { name: 'Главное меню' }).getByRole('link', { name: 'Журнал' })).toBeVisible();

    const publicApi = api(request);
    await publicApi('POST', '/auth/accept-teacher-invitation', { secret, password }, 410);
    const { token, user } = await publicApi('POST', '/auth/login', { email, password });
    expect(user.role).toBe('teacher');
    await api(request, token)('GET', '/academic/groups', undefined, 403);
    const row = page.getByRole('list', { name: 'Приглашения преподавателей' }).getByRole('listitem').filter({ hasText: email });
    await page.reload();
    await page.getByText('Пригласить преподавателя', { exact: true }).click();
    await expect(row).toContainText('Принято');
  } finally {
    await invite.close();
  }
});
