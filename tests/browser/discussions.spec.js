const { test, expect } = require('@playwright/test');
const { api, setupSchedule, login } = require('./fixtures');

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

  const token = (await api(request)('POST', '/auth/login', {
    email: process.env.LMS_ADMIN_EMAIL, password: process.env.LMS_ADMIN_PASSWORD,
  })).token;
  const admin = api(request, token);
  const { assignments } = await admin('GET', '/academic/groups');
  for (const assignment of assignments.filter(({ groupId }) => groupId === group.id)) {
    await admin('PUT', `/academic/groups/${group.id}/assignments/${assignment.courseId}`, { teacherId: null });
  }
  for (const student of [firstStudent, secondStudent]) {
    await admin('PUT', `/academic/users/${student.user.id}`, { groupId: null, role: 'student' });
  }
  const result = await admin('DELETE', `/academic/groups/${group.id}`, undefined, 409);
  expect(result.error).toBe('У группы есть история обсуждений');
});
