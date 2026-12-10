const { test, expect } = require('@playwright/test');
const { api, setupSchedule, login } = require('./fixtures');

test('оценка из ведомости преподавателя появляется в успеваемости студента', async ({ browser, request }) => {
  const data = await setupSchedule(request, { withMeetings: false });
  const admin = api(request, data.adminToken);
  const building = await admin('POST', '/facilities/buildings', { name: `Корпус ${data.group.id}` }, 201);
  const room = await admin('POST', '/facilities/rooms', { buildingId: building.id, number: '120', capacity: 30 }, 201);
  // Ведомость показывает занятия по сегодняшний день, поэтому создаём вчерашнее.
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const meeting = await admin('POST', '/journal/meetings', {
    title: 'Контрольная по графам', startsAt: `${yesterday}T10:00`, groupId: data.group.id, courseId: data.course.id,
    roomId: room.id, durationMinutes: 90, subgroup: null,
  }, 201);

  const teacher = await browser.newPage();
  const student = await browser.newPage();
  try {
    await login(teacher, data.teacher.user.email);
    await teacher.getByRole('navigation', { name: 'Главное меню' }).getByRole('link', { name: 'Ведомость' }).click();
    await expect(teacher.getByRole('combobox', { name: /Группа и курс/ })).toHaveValue(`${data.group.id}:${data.course.id}`);
    await teacher.getByRole('row').filter({ hasText: data.firstStudent.user.email })
      .getByRole('button', { name: /Изменить/ }).last().click();
    const dialog = teacher.getByRole('dialog');
    await dialog.getByLabel('Присутствовал').check();
    await dialog.getByLabel('Оценка').selectOption('9');
    await dialog.getByRole('button', { name: 'Сохранить' }).click();
    await expect(dialog).toBeHidden();
    await expect(teacher.getByRole('row').filter({ hasText: data.firstStudent.user.email })).toContainText('9');

    await login(student, data.firstStudent.user.email);
    await student.getByRole('navigation', { name: 'Главное меню' }).getByRole('link', { name: 'Успеваемость' }).click();
    const card = student.getByRole('article', { name: 'Алгоритмы' });
    await expect(card.getByRole('link', { name: /9/ })).toHaveAttribute('href', `/schedule?meeting=${meeting.id}`);
    await expect(card).toContainText('100%');
  } finally {
    await Promise.all([teacher.close(), student.close()]);
  }
});
