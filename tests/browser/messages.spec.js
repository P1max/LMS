const { test, expect } = require('@playwright/test');
const { setupSchedule, login } = require('./fixtures');

test('личное сообщение приходит в открытое окно по WebSocket, а страница одногруппника скрывает его оценки', async ({ browser, request }) => {
  const { firstStudent, secondStudent } = await setupSchedule(request, { withMeetings: false });
  const first = await browser.newPage();
  const second = await browser.newPage();
  try {
    await Promise.all([login(first, firstStudent.user.email), login(second, secondStudent.user.email)]);
    await Promise.all([first.goto(`/messages/${secondStudent.user.id}`), second.goto(`/messages/${firstStudent.user.id}`)]);
    await expect(first.getByText('онлайн')).toBeVisible();
    await expect(second.getByText('онлайн')).toBeVisible();

    const text = 'Скинешь задание по сеткам?';
    await first.getByLabel('Текст сообщения').fill(text);
    await first.getByRole('button', { name: 'Отправить' }).click();
    await expect(second.locator('.messages-bubble').filter({ hasText: text })).toBeVisible();

    await first.reload();
    await expect(first.locator('.messages-bubble.mine').filter({ hasText: text })).toContainText('прочитано');

    // Страница одногруппника: написать можно, а оценки скрыты; свою успеваемость студент видит.
    await first.goto(`/people/${secondStudent.user.id}`);
    await expect(first.getByText('Оценки и пропуски видят сам студент')).toBeVisible();
    await expect(first.getByRole('link', { name: 'Написать сообщение' })).toBeVisible();
    await first.goto(`/people/${firstStudent.user.id}`);
    await expect(first.getByRole('region', { name: 'Успеваемость' })).toBeVisible();
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
});
