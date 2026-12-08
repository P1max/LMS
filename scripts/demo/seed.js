const { randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { writeFile } = require('node:fs/promises');
const path = require('node:path');
const ExcelJS = require('exceljs');
const { DateTime } = require('luxon');

const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const mailTimeout = 15_000;

function api(origin, token) {
  return async (method, route, data) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const workbook = Buffer.isBuffer(data);
    if (data !== undefined) headers['Content-Type'] = workbook ? xlsxType : 'application/json';
    const response = await fetch(origin + '/api' + route, {
      method, headers, body: workbook ? data : JSON.stringify(data), signal: AbortSignal.timeout(15_000),
    });
    const isJson = response.headers.get('content-type')?.includes('application/json');
    const payload = isJson ? await response.json() : Buffer.from(await response.arrayBuffer());
    if (!response.ok) throw new Error(`${method} ${route} — ${payload.error || response.status}`);
    return payload.data ?? payload;
  };
}

async function mailBody(mailbox, email) {
  const deadline = Date.now() + mailTimeout;
  while (Date.now() < deadline) {
    const inbox = await fetch(mailbox + '/api/v1/messages', { signal: AbortSignal.timeout(5000) });
    if (!inbox.ok) throw new Error(`Mailpit вернул HTTP ${inbox.status}`);
    const { messages } = await inbox.json();
    const message = messages?.find(({ To }) => To.some(({ Address }) => Address === email));
    if (message) {
      const body = await fetch(`${mailbox}/view/${message.ID}.txt`, { signal: AbortSignal.timeout(5000) });
      if (!body.ok) throw new Error(`Не удалось открыть письмо в Mailpit (HTTP ${body.status})`);
      return body.text();
    }
    await delay(250);
  }
  throw new Error(`Mailpit не получил письмо для ${email}`);
}

async function createAccount({ origin, mailbox, admin, role, email, name }) {
  const publicApi = api(origin);
  const password = randomBytes(12).toString('hex');
  if (role === 'Преподаватель') {
    await admin('POST', '/academic/teacher-invitations', { email });
    const [, secret] = (await mailBody(mailbox, email)).match(/\/accept-invitation#([\w-]{43})/) || [];
    if (!secret) throw new Error('В письме нет ссылки приглашения');
    await publicApi('POST', '/auth/accept-teacher-invitation', { secret, password });
  } else {
    await publicApi('POST', '/auth/registration-code', { email });
    const [, code] = (await mailBody(mailbox, email)).match(/Код подтверждения: (\d{6})/) || [];
    if (!code) throw new Error('В письме нет кода регистрации');
    await publicApi('POST', '/auth/register', { email, password, code });
  }
  const { token, user } = await publicApi('POST', '/auth/login', { email, password });
  const request = api(origin, token);
  await request('PATCH', '/profile', { displayName: name });
  return { role, email, password, id: user.id, request };
}

async function prepareWorkbooks(admin, directory, { group, course, day, room, roomNumber, building }) {
  const template = await admin('GET', '/journal/excel/template');
  for (const [file, time, expected] of [
    ['расписание-с-конфликтом.xlsx', '09:20', 'conflict'],
    ['расписание-исправлено.xlsx', '15:00', 'ready'],
  ]) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(template);
    workbook.getWorksheet('Расписание').addRow([
      group.name, course.id, course.title, 'Практикум по вёрстке', `${day}T${time}`, 45,
      `${building.name} / ${roomNumber}`, room.id,
    ]);
    const contents = Buffer.from(await workbook.xlsx.writeBuffer());
    const preview = await admin('POST', '/journal/excel/preview', contents);
    if (preview.entries.length !== 1 || preview.entries[0].status !== expected) {
      throw new Error(`Не удалось проверить демонстрационный файл «${file}»`);
    }
    await writeFile(path.join(directory, file), contents);
  }
}

async function seedDemo({ directory, origin, mailbox, adminLogin, zone }) {
  const credentials = { ...adminLogin, role: 'Администратор' };
  const { token } = await api(origin)('POST', '/auth/login', adminLogin);
  const admin = api(origin, token);
  const course = (await admin('GET', '/learning/courses')).find(({ title }) => title === 'Web Development Basics');
  if (!course) throw new Error('В локальном стенде отсутствует демонстрационный курс');

  const [teacher, leader, student, secondStudent] = await Promise.all([
    ['Преподаватель', 'teacher', 'Мария Волкова'],
    ['Староста', 'leader', 'Алина Новик'],
    ['Студент', 'student', 'Максим Коваль'],
    ['Студент второй подгруппы', 'subgroup2', 'Ольга Сокол'],
  ].map(([role, address, name]) => createAccount({ origin, mailbox, admin, role, email: `${address}@semester.test`, name })));
  const group = await admin('POST', '/academic/groups', { name: 'ИС-21 · демо' });
  for (const [account, subgroup] of [[leader, 1], [student, 1], [secondStudent, 2]]) {
    await admin('PUT', `/academic/users/${account.id}`, { role: 'student', groupId: group.id, subgroup });
    await account.request('PUT', `/learning/courses/${course.id}/enrollment`);
  }
  await admin('PUT', `/academic/groups/${group.id}`, { name: group.name, leaderId: leader.id });
  await admin('PUT', `/academic/groups/${group.id}/assignments/${course.id}`, { teacherId: teacher.id });

  const building = await admin('POST', '/facilities/buildings', { name: 'Главный корпус' });
  const roomNumber = '302';
  const room = await admin('POST', '/facilities/rooms', { buildingId: building.id, number: roomNumber, capacity: 30 });
  const otherRoom = await admin('POST', '/facilities/rooms', { buildingId: building.id, number: '417', capacity: 24 });
  const today = DateTime.now().setZone(zone).startOf('day');
  const day = today.plus({ days: 1 }).toISODate();
  const yesterday = today.minus({ days: 1 }).toISODate();
  const twoDaysAgo = today.minus({ days: 2 }).toISODate();
  const addMeeting = (title, startsAt, roomId = room.id, subgroup = null) => admin('POST', '/journal/meetings', {
    groupId: group.id, courseId: course.id, title, startsAt, roomId, subgroup, durationMinutes: 80,
  });

  const graded = await addMeeting('Практика по CSS', `${twoDaysAgo}T09:00`);
  const missed = await addMeeting('Разбор домашних заданий', `${yesterday}T09:00`);
  const upcoming = await addMeeting('Вёрстка: сетки', `${day}T09:00`);
  await addMeeting('Лабораторная по сеткам', `${day}T11:00`, room.id, 1);
  await addMeeting('Лабораторная по сеткам', `${day}T12:30`, otherRoom.id, 2);

  await teacher.request('PUT', `/journal/meetings/${graded.id}/records/${student.id}`, { attendance: 'present', grade: 9 });
  await leader.request('PUT', `/journal/meetings/${missed.id}/records/${student.id}`, { attendance: 'absent' });
  await prepareWorkbooks(admin, directory, { group, course, day, room, roomNumber, building });

  return [
    'Локальное демо LMS «Семестр»',
    '',
    `Вход: ${origin}/login`,
    `Почта Mailpit: ${mailbox}`,
    `Дневное расписание: ${origin}/schedule/week?week=${day}&view=day`,
    `Журнал ближайшей пары: ${origin}/journal/${upcoming.id}`,
    `Кабинет студента: ${origin}/student`,
    `Обсуждение: ${origin}/discussions/groups/${group.id}/courses/${course.id}`,
    '',
    ...[credentials, teacher, leader, student, secondStudent].map(({ role, email, password }) => `${role}: ${email} / ${password}`),
    '',
    'Откройте каждую роль в отдельном профиле браузера.',
    'Файлы Excel находятся рядом. Конфликтный файл пересекается с парой «Вёрстка: сетки» в 09:00. Исправленный добавляет занятие в 15:00.',
    'В журнале «Вёрстка: сетки» можно поставить Н и оценку. Для проверки письма старосте перенесите эту пару с 09:00 на 09:30.',
    '',
  ].join('\n');
}

module.exports = { seedDemo };
