const { test, expect } = require('@playwright/test');
const { setupSchedule, login } = require('./fixtures');

test('сообщение приходит во второе окно по Socket.IO и остаётся в MongoDB после обновления', async ({ browser, request }) => {
  const { group, course, firstStudent, secondStudent } = await setupSchedule(request, { withMeetings: false });
  const first = await browser.newPage();
  const second = await browser.newPage();
  try {
    const path = `/discussions/groups/${group.id}/courses/${course.id}`;
    await Promise.all([login(first, firstStudent.user.email), login(second, secondStudent.user.email)]);
    await Promise.all([first.goto(path), second.goto(path)]);
    const send = (page) => page.getByRole('button', { name: 'Отправить' });
    const text = 'В какой аудитории сегодня консультация?';
    await first.getByLabel('Сообщение').fill(text);
    await expect(send(first)).toBeEnabled();
    await second.getByLabel('Сообщение').fill('Черновик');
    await expect(send(second)).toBeEnabled();
    await send(first).click();
    await expect(second.getByText(text, { exact: true })).toBeVisible();
    await second.reload();
    await expect(second.getByText(text, { exact: true })).toBeVisible();
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
});
