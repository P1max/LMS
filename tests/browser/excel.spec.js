const { test, expect } = require('@playwright/test');
const ExcelJS = require('exceljs');
const { api, setupSchedule, login } = require('./fixtures');

const mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

test('Excel показывает строку и причины пересечения, исправленный файл можно сохранить', async ({ page, request }) => {
  const { group, course } = await setupSchedule(request, { withMeetings: false });
  const credentials = { email: process.env.LMS_ADMIN_EMAIL, password: process.env.LMS_ADMIN_PASSWORD };
  const { token } = await api(request)('POST', '/auth/login', credentials);
  const admin = api(request, token);
  const building = await admin('POST', '/facilities/buildings', { name: 'Корпус Excel' }, 201);
  const { id: roomId } = await admin('POST', '/facilities/rooms', { buildingId: building.id, number: '210', capacity: 30 }, 201);
  const day = '2027-03-15';
  await admin('POST', '/journal/meetings', {
    groupId: group.id, courseId: course.id, roomId, title: 'Занятая пара Excel', startsAt: day + 'T09:00', durationMinutes: 90,
  }, 201);

  const template = await request.get('/api/journal/excel/template', { headers: { Authorization: `Bearer ${token}` } });
  expect(template.ok()).toBe(true);
  const source = await template.body();
  const title = 'Пара из Excel';
  async function spreadsheet(time) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(source);
    workbook.getWorksheet('Расписание').addRow([
      group.name, course.id, course.title, title, day + 'T' + time, 45, 'Корпус Excel / 210', roomId,
    ]);
    return { name: 'schedule.xlsx', mimeType, buffer: await workbook.xlsx.writeBuffer() };
  }

  await login(page, credentials.email, credentials.password);
  await page.goto('/journal');
  await page.getByText('Расписание в Excel', { exact: true }).click();
  const file = page.getByLabel('Файл расписания');
  const previewButton = page.getByRole('button', { name: 'Проверить файл' });
  const importButton = page.getByRole('button', { name: 'Сохранить расписание' });

  await file.setInputFiles(await spreadsheet('09:15'));
  await previewButton.click();
  const row = page.getByRole('row').filter({ hasText: title });
  await expect(row.getByRole('rowheader')).toHaveText('2');
  await expect(row).toContainText('Пересечение');
  for (const hint of ['группе', 'аудитории', 'преподавателю', 'Занятая пара Excel']) {
    await expect(row).toContainText(hint);
  }
  await expect(importButton).toBeDisabled();

  await file.setInputFiles(await spreadsheet('15:00'));
  await previewButton.click();
  await expect(row).toContainText('Будет добавлено');
  await importButton.click();
  await expect(page.getByRole('status')).toHaveText('Занятий добавлено: 1');
  const { meetings } = await admin('GET', '/journal/schedule/week?week=' + day);
  expect(meetings).toEqual(expect.arrayContaining([expect.objectContaining({ title, roomId })]));
});
