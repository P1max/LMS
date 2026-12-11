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

async function createAccount({ origin, mailbox, admin, role, email, name, password }) {
  const publicApi = api(origin);
  if (role === 'Преподаватель') {
    await admin('POST', '/academic/teacher-invitations', { email });
    const [, secret] = (await mailBody(mailbox, email)).match(/\/accept-invitation#([\w-]{43})/) || [];
    if (!secret) throw new Error('В письме нет ссылки приглашения');
    await publicApi('POST', '/auth/accept-teacher-invitation', { secret, password });
  } else {
    // Аккаунт студента создаёт деканат, студент активирует его кодом из письма.
    await admin('POST', '/academic/users', { email, displayName: name });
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
    ['расписание-исправлено.xlsx', '15:30', 'ready'],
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

// Лёгкие пароли только для локального демо: стенд слушает 127.0.0.1 и создаётся заново командой `npm run demo -- fresh`.
const easyPasswords = { teacher: 'teacher123', leader: 'leader123', student: 'student123', subgroup2: 'student123' };
const crowdPassword = 'demo12345';

function random(seed) {
  let value = seed;
  return () => { value = (value * 1103515245 + 12345) % 2147483648; return value / 2147483648; };
}

const extraTeachers = [
  ['ivanov', 'Иван Иванов'], ['petrova', 'Елена Петрова'], ['sidorov', 'Павел Сидоров'],
];
const extraStudents = {
  'ИС-21': ['Дарья Ким', 'Артём Белый', 'Полина Зуева', 'Никита Орлов', 'Софья Лис', 'Егор Мороз'],
  'ИС-22': ['Анна Гром', 'Кирилл Лебедь', 'Вероника Шуст', 'Денис Пух', 'Яна Кравец', 'Илья Ткач', 'Мила Рудь', 'Тимур Ахмедов'],
  'ПИ-21': ['Глеб Савич', 'Алиса Мельник', 'Роман Жук', 'Ева Сыч', 'Марк Голуб', 'Ксения Дуб', 'Лев Чайка'],
};
const extraCourses = [
  ['db', 'Базы данных', 'Проектирование схем, SQL, транзакции и индексы.', 'Иван Иванов'],
  ['algo', 'Алгоритмы и структуры данных', 'Сложность, сортировки, графы и динамическое программирование.', 'Иван Иванов'],
  ['eng', 'Английский язык', 'Профессиональный английский для IT-специалистов.', 'Елена Петрова'],
  ['math', 'Высшая математика', 'Пределы, производные, интегралы и ряды.', 'Павел Сидоров'],
];
const demoMaterials = {
  db: [
    ['Реляционная модель', [
      ['text', 'Таблица — это отношение: набор строк с одинаковыми столбцами. Первичный ключ однозначно определяет строку, внешний ключ ссылается на строку другой таблицы.'],
      ['code', 'CREATE TABLE groups (id serial PRIMARY KEY, name text UNIQUE NOT NULL);\nCREATE TABLE students (\n  id serial PRIMARY KEY,\n  name text NOT NULL,\n  group_id int REFERENCES groups(id)\n);'],
      ['practice', 'Спроектируйте таблицы «Аудитория» и «Корпус» для нашего вуза. Какие поля станут ключами?'],
    ]],
    ['Нормализация', [
      ['text', '1НФ — атомарные значения. 2НФ — нет зависимостей от части составного ключа. 3НФ — нет транзитивных зависимостей: неключевые поля зависят только от ключа.'],
      ['code', '-- Было: orders(id, customer_name, customer_phone, total)\n-- Стало:\ncustomers(id, name, phone)\norders(id, customer_id REFERENCES customers, total)'],
      ['practice', 'Приведите к 3НФ таблицу «Ведомость(студент, группа, староста_группы, предмет, оценка)».'],
    ]],
    ['Индексы и планы запросов', [
      ['text', 'Индекс ускоряет поиск, но замедляет запись. EXPLAIN ANALYZE показывает реальный план: Seq Scan — полный перебор, Index Scan — поиск по индексу.'],
      ['code', 'CREATE INDEX ON class_records (student_id);\nEXPLAIN ANALYZE SELECT * FROM class_records WHERE student_id = 42;'],
      ['practice', 'Найдите в своём проекте самый частый запрос и проверьте, использует ли он индекс.'],
    ]],
  ],
  algo: [
    ['Оценка сложности', [
      ['text', 'O-нотация описывает рост времени работы с ростом входа. Двойной вложенный цикл по n элементам — O(n²), бинарный поиск — O(log n).'],
      ['practice', 'Оцените сложность поиска дубликатов в массиве двумя способами: вложенными циклами и через Set.'],
    ]],
    ['Сортировки', [
      ['text', 'Сортировка слиянием всегда O(n log n) и устойчива. Быстрая сортировка в среднем быстрее, но в худшем случае O(n²).'],
      ['code', 'function mergeSort(a) {\n  if (a.length < 2) return a;\n  const mid = a.length >> 1;\n  return merge(mergeSort(a.slice(0, mid)), mergeSort(a.slice(mid)));\n}'],
      ['practice', 'Реализуйте merge и проверьте сортировку на массиве из 100 000 случайных чисел.'],
    ]],
  ],
};
const topics = {
  web: ['Flexbox на практике', 'Адаптивная вёрстка', 'Формы и валидация', 'Доступность интерфейса'],
  db: ['Реляционная модель', 'Нормализация', 'JOIN и подзапросы', 'Индексы и планы запросов'],
  algo: ['Оценка сложности', 'Сортировки', 'Поиск в графах', 'Динамическое программирование'],
  eng: ['Technical vocabulary', 'Code review in English', 'Writing documentation', 'Job interview'],
  math: ['Пределы', 'Производная', 'Интегралы', 'Числовые ряды'],
};
// [день недели, время, курс, аудитория, тип]
// Последний элемент — учебные недели четырёхнедельного цикла, в которые идёт пара (по умолчанию каждую неделю).
const timetable = {
  'ИС-21': [[1, '10:05', 'db', '101', 'Лекция'], [1, '12:00', 'eng', '205', 'Практика', [1, 3]], [2, '10:05', 'algo', '210', 'Лекция'],
    [2, '12:00', 'algo', '210', 'Лабораторная', [2, 4]], [3, '12:00', 'db', '210', 'Лабораторная', [1, 2]],
    [4, '13:35', 'eng', '205', 'Практика'], [5, '10:05', 'web', '302', 'Практика']],
  'ИС-22': [[1, '08:30', 'math', '101', 'Лекция'], [1, '10:05', 'web', '417', 'Практика'], [2, '08:30', 'db', '101', 'Лекция'],
    [3, '10:05', 'math', '101', 'Практика', [2, 4]], [4, '12:00', 'web', '417', 'Лабораторная'], [5, '08:30', 'db', '210', 'Лабораторная', [1, 3]]],
  'ПИ-21': [[1, '12:00', 'algo', '210', 'Лекция'], [2, '12:00', 'eng', '205', 'Практика', [1, 3]], [3, '08:30', 'math', '101', 'Лекция'],
    [4, '10:05', 'algo', '210', 'Лабораторная', [3]], [5, '12:00', 'eng', '205', 'Практика']],
};

async function seedDemo({ directory, origin, mailbox, adminLogin, zone, backend }) {
  const credentials = { ...adminLogin, role: 'Администратор' };
  const { token } = await api(origin)('POST', '/auth/login', adminLogin);
  const admin = api(origin, token);
  await admin('PATCH', '/profile', { displayName: 'Деканат ФКСиС' });
  const course = (await admin('GET', '/learning/courses')).find(({ title }) => title === 'Web Development Basics');
  if (!course) throw new Error('В локальном стенде отсутствует демонстрационный курс');

  const [teacher, leader, student, secondStudent] = await Promise.all([
    ['Преподаватель', 'teacher', 'Мария Волкова'],
    ['Староста', 'leader', 'Алина Новик'],
    ['Студент', 'student', 'Максим Коваль'],
    ['Студент второй подгруппы', 'subgroup2', 'Ольга Сокол'],
  ].map(([role, address, name]) => createAccount({
    origin, mailbox, admin, role, email: `${address}@semester.test`, name, password: easyPasswords[address],
  })));
  const group = await admin('POST', '/academic/groups', { name: 'ИС-21' });
  for (const [account, subgroup] of [[leader, 1], [student, 1], [secondStudent, 2]]) {
    await admin('PUT', `/academic/users/${account.id}`, { role: 'student', groupId: group.id, subgroup });
    await account.request('PUT', `/learning/courses/${course.id}/enrollment`);
  }
  await admin('PUT', `/academic/groups/${group.id}`, { name: group.name, leaderId: leader.id });
  await admin('PUT', `/academic/groups/${group.id}/assignments/${course.id}`, { teacherId: teacher.id });

  const building = await admin('POST', '/facilities/buildings', { name: 'Главный корпус', address: 'пр. Независимости, 4' });
  const secondBuilding = await admin('POST', '/facilities/buildings', { name: 'Корпус 2', address: 'ул. Гикало, 9' });
  const roomNumber = '302';
  const room = await admin('POST', '/facilities/rooms', { buildingId: building.id, number: roomNumber, capacity: 30, equipment: 'Проектор' });
  const otherRoom = await admin('POST', '/facilities/rooms', { buildingId: building.id, number: '417', capacity: 24, equipment: 'Компьютеры' });
  const rooms = { 302: room, 417: otherRoom,
    101: await admin('POST', '/facilities/rooms', { buildingId: building.id, number: '101', capacity: 120, equipment: 'Лекционная, микрофон' }),
    205: await admin('POST', '/facilities/rooms', { buildingId: secondBuilding.id, number: '205', capacity: 28, equipment: 'Интерактивная доска' }),
    210: await admin('POST', '/facilities/rooms', { buildingId: secondBuilding.id, number: '210', capacity: 20, equipment: 'Компьютерный класс' }),
  };
  await admin('POST', '/facilities/rooms', { buildingId: secondBuilding.id, number: '118', capacity: 40, equipment: 'Проектор' });
  const today = DateTime.now().setZone(zone).startOf('day');
  const day = today.plus({ days: 1 }).toISODate();
  const yesterday = today.minus({ days: 1 }).toISODate();
  const twoDaysAgo = today.minus({ days: 2 }).toISODate();
  const addMeeting = (title, startsAt, roomId = room.id, subgroup = null) => admin('POST', '/journal/meetings', {
    groupId: group.id, courseId: course.id, title, startsAt, roomId, subgroup, durationMinutes: 85,
  });

  const graded = await addMeeting('Практика по CSS', `${twoDaysAgo}T08:30`);
  const missed = await addMeeting('Разбор домашних заданий', `${yesterday}T08:30`);
  const upcoming = await addMeeting('Вёрстка: сетки', `${day}T08:30`);
  await addMeeting('Лабораторная по сеткам', `${day}T10:05`, room.id, 1);
  await addMeeting('Лабораторная по сеткам', `${day}T12:00`, otherRoom.id, 2);

  await teacher.request('PUT', `/journal/meetings/${graded.id}/records/${student.id}`, { attendance: 'present', grade: 9 });
  await leader.request('PUT', `/journal/meetings/${missed.id}/records/${student.id}`, { attendance: 'absent' });
  await prepareWorkbooks(admin, directory, { group, course, day, room, roomNumber, building });

  // Массовка: преподаватели, студенты, группы, курсы, недельное расписание и отметки за прошлые недели.
  console.log('Наполняем университет: группы, студенты, расписание и оценки…');
  const crowd = [
    ...extraTeachers.map(([login, name]) => ({ email: `${login}@semester.test`, name, role: 'teacher', password: crowdPassword })),
    ...Object.entries(extraStudents).flatMap(([groupName, names]) => names.map((name, index) => ({
      email: `${groupName === 'ИС-21' ? 'is21' : groupName === 'ИС-22' ? 'is22' : 'pi21'}-${index + 1}@semester.test`,
      name, role: 'student', password: crowdPassword, groupName, subgroup: (index % 2) + 1,
    }))),
  ];
  await backend('users', crowd.map(({ email, name, role, password }) => ({ email, name, role, password })));
  const ids = new Map((await admin('GET', '/admin/users')).map(({ id, email }) => [email, id]));
  const groups = { 'ИС-21': group };
  for (const name of ['ИС-22', 'ПИ-21']) groups[name] = await admin('POST', '/academic/groups', { name });
  for (const person of crowd.filter(({ role }) => role === 'student')) {
    await admin('PUT', `/academic/users/${ids.get(person.email)}`, { role: 'student', groupId: groups[person.groupName].id, subgroup: person.subgroup });
  }
  await admin('PUT', `/academic/groups/${groups['ИС-22'].id}`, { name: 'ИС-22', leaderId: ids.get('is22-1@semester.test') });
  await admin('PUT', `/academic/groups/${groups['ПИ-21'].id}`, { name: 'ПИ-21', leaderId: ids.get('pi21-2@semester.test') });

  const courses = { web: course };
  for (const [key, title, description, teacherName] of extraCourses) {
    courses[key] = await admin('POST', '/courses', { title, description, teacher: teacherName, durationHours: 72, status: 'published' });
  }
  const teacherIds = { web: teacher.id, db: ids.get('ivanov@semester.test'), algo: ids.get('ivanov@semester.test'),
    eng: ids.get('petrova@semester.test'), math: ids.get('sidorov@semester.test') };
  for (const [groupName, slots] of Object.entries(timetable)) {
    for (const key of new Set(slots.map(([, , courseKey]) => courseKey))) {
      if (groupName === 'ИС-21' && key === 'web') continue;
      await admin('PUT', `/academic/groups/${groups[groupName].id}/assignments/${courses[key].id}`, { teacherId: teacherIds[key] });
    }
  }

  const teacherApis = { [teacher.id]: teacher.request };
  for (const [login] of extraTeachers) {
    const session = await api(origin)('POST', '/auth/login', { email: `${login}@semester.test`, password: crowdPassword });
    teacherApis[session.user.id] = api(origin, session.token);
  }
  const roster = (groupName) => [...crowd.filter((person) => person.groupName === groupName).map(({ email }) => ids.get(email)),
    ...(groupName === 'ИС-21' ? [leader.id, student.id, secondStudent.id] : [])];
  const pick = random(20261210);
  const monday = today.startOf('week');
  // Семестр начинается 1 сентября; номер учебной недели считается так же, как на сервере.
  const termStart = DateTime.fromISO(`${today.year}-09-01`, { zone }).startOf('week');
  const studyWeek = (date) => ((Math.round(date.startOf('week').diff(termStart, 'weeks').weeks) % 4) + 4) % 4 + 1;
  let created = 0;
  for (const weekOffset of [-3, -2, -1, 0, 1]) {
    for (const [groupName, slots] of Object.entries(timetable)) {
      for (const [index, [weekday, time, key, roomKey, kind, weeks = [1, 2, 3, 4]]] of slots.entries()) {
        const date = monday.plus({ weeks: weekOffset, days: weekday - 1 });
        if (!weeks.includes(studyWeek(date))) continue;
        const title = `${kind}: ${topics[key][(weekOffset + 3 + index) % topics[key].length]}`;
        let meeting;
        try {
          meeting = await admin('POST', '/journal/meetings', {
            groupId: groups[groupName].id, courseId: courses[key].id, title, startsAt: `${date.toISODate()}T${time}`,
            roomId: rooms[roomKey].id, subgroup: null, durationMinutes: 85,
          });
          created += 1;
        } catch { continue; } // пересечение с занятиями сценария защиты — просто пропускаем
        if (date >= today) continue;
        const teacherApi = teacherApis[teacherIds[key]];
        for (const studentId of roster(groupName)) {
          const roll = pick();
          const attendance = roll < 0.8 ? 'present' : roll < 0.87 ? 'late' : roll < 0.96 ? 'absent' : 'excused';
          const grade = attendance !== 'absent' && attendance !== 'excused' && pick() < 0.45 ? 5 + Math.floor(pick() * 6) : null;
          await teacherApi('PUT', `/journal/meetings/${meeting.id}/records/${studentId}`, { attendance, grade });
        }
      }
    }
  }

  const term = await admin('POST', '/journal/planning/terms', {
    name: 'Осенний семестр 2026', startsOn: `${today.year}-09-01`, endsOn: `${today.year}-12-31`,
  }).catch(() => null);

  const nextWeek = monday.plus({ weeks: 1 });
  const ivanov = teacherApis[ids.get('ivanov@semester.test')];
  const booked = await teacher.request('POST', '/journal/requests', {
    groupId: group.id, courseId: course.id, title: 'Консультация по курсовым проектам', startsAt: `${nextWeek.plus({ days: 2 }).toISODate()}T15:30`,
    durationMinutes: 85, roomId: otherRoom.id, comment: 'Студенты просили разобрать вопросы перед защитой',
  }).catch(() => null);
  const extra = await ivanov('POST', '/journal/requests', {
    groupId: groups['ИС-22'].id, courseId: courses.db.id, title: 'Дополнительная лабораторная по SQL',
    startsAt: `${nextWeek.plus({ days: 3 }).toISODate()}T15:30`, durationMinutes: 85, roomId: rooms[210].id, comment: '',
  }).catch(() => null);
  const cancelled = await ivanov('POST', '/journal/requests', {
    groupId: groups['ПИ-21'].id, courseId: courses.algo.id, title: 'Отработка пропущенной лекции',
    startsAt: `${nextWeek.plus({ days: 4 }).toISODate()}T15:30`, durationMinutes: 85, roomId: rooms[101].id, comment: '',
  }).catch(() => null);
  if (cancelled) await ivanov('DELETE', `/journal/requests/${cancelled.id}`).catch(() => null);

  // Материалы занятий: преподаватель пишет конспект, пример и задание для своей группы и публикует их.
  console.log('Материалы, прогресс студентов и обсуждения…');
  const materialsFor = async (teacherApi, groupId, courseId, lessons) => {
    const base = `/materials/groups/${groupId}/courses/${courseId}/lessons`;
    for (const [title, blocks] of lessons) {
      const { id } = await teacherApi('POST', base, {});
      const draft = await teacherApi('PUT', `${base}/${id}/draft`, { title, blocks: blocks.map(([kind, text]) => ({ kind, text })), revision: 0 });
      await teacherApi('PUT', `${base}/${id}/publication`, { revision: draft.revision });
    }
  };
  await materialsFor(ivanov, group.id, courses.db.id, demoMaterials.db);
  await materialsFor(ivanov, groups['ИС-22'].id, courses.db.id, demoMaterials.db.slice(0, 2));
  await materialsFor(ivanov, groups['ПИ-21'].id, courses.algo.id, demoMaterials.algo);

  // Студенты ИС-21 записываются на курсы и проходят часть занятий — из этого строится аналитика преподавателя.
  const studentApis = { [student.id]: student.request, [leader.id]: leader.request, [secondStudent.id]: secondStudent.request };
  for (const index of [1, 2, 3, 4, 5, 6]) {
    const session = await api(origin)('POST', '/auth/login', { email: `is21-${index}@semester.test`, password: crowdPassword });
    studentApis[session.user.id] = api(origin, session.token);
  }
  const webLessons = await teacher.request('GET', `/discussions/groups/${group.id}/courses/${course.id}/lessons`);
  const dbLessons = await ivanov('GET', `/discussions/groups/${group.id}/courses/${courses.db.id}/lessons`);
  const ivs21 = Object.values(studentApis);
  for (const [position, request] of ivs21.entries()) {
    await request('PUT', `/learning/courses/${course.id}/enrollment`).catch(() => null);
    await request('PUT', `/learning/courses/${courses.db.id}/enrollment`).catch(() => null);
    // Первое занятие прошли почти все, второе — половина, третье — единицы.
    for (const [lessonIndex, share] of [[0, 0.9], [1, 0.5], [2, 0.2]]) {
      if (position / ivs21.length >= share) continue;
      if (webLessons[lessonIndex]) await request('PUT', `/learning/courses/${course.id}/lessons/${webLessons[lessonIndex].id}/completion`).catch(() => null);
      if (dbLessons[lessonIndex]) await request('PUT', `/learning/courses/${courses.db.id}/lessons/${dbLessons[lessonIndex].id}/completion`).catch(() => null);
    }
  }
  const lesson = (list, index) => list[index]?.id ?? null;
  await backend('discussions', [
    ...[
      ['teacher', null, 'Добрый день! Здесь задаём вопросы по курсу. Отвечаю в течение дня, срочное — в личные сообщения.', 4300],
      ['student', lesson(webLessons, 1), 'Почему после setState console.log в том же обработчике показывает старое значение?', 2900],
      ['is21-2', lesson(webLessons, 1), 'У меня то же самое, и ещё компонент рендерится дважды. Это ошибка?', 2880],
      ['teacher', null, 'Новое состояние появится на следующем рендере, а двойной рендер — это StrictMode, он бывает только в режиме разработки.', 2700],
      ['leader', null, 'Напоминаю: лабораторную по сеткам сдаём до пятницы, список очереди скину в личку.', 1400],
      ['is21-4', lesson(webLessons, 2), 'Чем Socket.IO отличается от обычного WebSocket? В лабораторной можно взять чистый WebSocket?', 600],
      ['subgroup2', lesson(webLessons, 2), 'А как сервер понимает, в какую комнату отправить сообщение?', 560],
      ['teacher', null, 'Socket.IO добавляет поверх WebSocket переподключение и комнаты. Комната — это группа и курс, сервер добавляет туда сокет после проверки доступа. Чистый WebSocket тоже можно.', 400],
    ].map(([login, lessonId, text, minutesAgo]) => ({ groupId: group.id, courseId: course.id, lessonId, from: `${login}@semester.test`, text, minutesAgo })),
    ...[
      ['ivanov', null, 'Коллеги, по курсу баз данных выложил конспекты первых трёх занятий в программе курса.', 5000],
      ['is21-1', lesson(dbLessons, 1), 'В примере нормализации таблица заказов уже в 3НФ или нужно ещё разбивать?', 1900],
      ['is21-3', lesson(dbLessons, 1), 'Тоже не понял про транзитивные зависимости, можно ещё пример?', 1850],
      ['ivanov', null, 'Таблица в 3НФ. Транзитивные зависимости разберём на лекции в понедельник, будет отдельный слайд.', 1700],
      ['student', lesson(dbLessons, 2), 'EXPLAIN показывает Seq Scan, хотя индекс создан. Это из-за маленькой таблицы?', 300],
    ].map(([login, lessonId, text, minutesAgo]) => ({ groupId: group.id, courseId: courses.db.id, lessonId, from: `${login}@semester.test`, text, minutesAgo })),
  ]);

  await backend('messages', [
    { from: 'student@semester.test', to: 'teacher@semester.test', text: 'Мария Сергеевна, здравствуйте! Можно сдать лабораторную по сеткам в четверг?', minutesAgo: 300 },
    { from: 'teacher@semester.test', to: 'student@semester.test', text: 'Здравствуйте, Максим. Да, приходите после пары в 417.', minutesAgo: 280 },
    { from: 'student@semester.test', to: 'teacher@semester.test', text: 'Спасибо!', minutesAgo: 279 },
    { from: 'leader@semester.test', to: 'student@semester.test', text: 'Макс, завтра первая пара в 302, не опаздывай 🙂', minutesAgo: 45, read: false },
    { from: 'leader@semester.test', to: 'teacher@semester.test', text: 'Мария Сергеевна, отметила отсутствующих на вчерашней паре.', minutesAgo: 120 },
    { from: 'ivanov@semester.test', to: 'teacher@semester.test', text: 'Мария, поменяемся аудиториями в пятницу? Мне нужен компьютерный класс.', minutesAgo: 60, read: false },
    { from: 'is21-1@semester.test', to: 'student@semester.test', text: 'Скинешь конспект по нормализации?', minutesAgo: 1500 },
    { from: 'student@semester.test', to: 'is21-1@semester.test', text: 'Да, вечером пришлю', minutesAgo: 1490 },
  ]);

  return [
    'Локальное демо LMS «Семестр»',
    '',
    `Вход: ${origin}/login`,
    `Почта Mailpit: ${mailbox}`,
    `Дневное расписание: ${origin}/schedule/week?week=${day}&view=day`,
    `Журнал ближайшей пары: ${origin}/journal/${upcoming.id}`,
    `Кабинет студента: ${origin}/student`,
    `Бронирование аудиторий: ${origin}/requests`,
    `Сообщения: ${origin}/messages`,
    `Обсуждение группы: ${origin}/discussions/groups/${group.id}/courses/${course.id}`,
    '',
    'Основные роли (лёгкие пароли только для локального демо):',
    ...[credentials, teacher, leader, student, secondStudent].map(({ role, email, password }) => `  ${role}: ${email} / ${password}`),
    '',
    `Остальные аккаунты — пароль ${crowdPassword}:`,
    '  Преподаватели: ivanov@semester.test (БД, алгоритмы), petrova@semester.test (английский), sidorov@semester.test (математика)',
    '  Студенты ИС-21: is21-1 … is21-6@semester.test',
    '  Студенты ИС-22: is22-1 … is22-8@semester.test (is22-1 — староста)',
    '  Студенты ПИ-21: pi21-1 … pi21-7@semester.test (pi21-2 — староста)',
    '',
    `Создано пар в сетке: ${created}. Брони: ${[booked, extra].filter(Boolean).length} активные, ${cancelled ? 1 : 0} отменённая.`,
    term ? 'Семестр «Осенний семестр 2026» создан: в «Планировании семестра» можно загрузить праздники Беларуси из Nager.Date.' : '',
    '',
    'Откройте каждую роль в отдельном профиле браузера.',
    'Файлы Excel находятся рядом. Конфликтный файл пересекается с парой «Вёрстка: сетки» в 08:30. Исправленный добавляет занятие в 15:30.',
    'В журнале «Вёрстка: сетки» можно поставить Н и оценку. Для проверки письма старосте перенесите эту пару с 08:30 на 13:35.',
    '',
  ].join('\n');
}

module.exports = { seedDemo };
