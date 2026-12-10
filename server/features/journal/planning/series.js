const { createHmac } = require('node:crypto');
const { DateTime } = require('luxon');
const { rows, validId, fail } = require('../../academic/store');
const { roomCatalog, matchRoom, clean } = require('../../facilities/store');
const { meetingFields, storedOverlaps, resourceLabels } = require('../meetingStore');
const { assignments, matchKey, sheetConflict } = require('../excel/plan');
const { scheduleZone } = require('../scheduleTime');
const { expandRule } = require('./calendar');
const { holidaysBetween } = require('./holidays');

async function readTerm(termId, transaction) {
  const [term] = await rows('SELECT * FROM "AcademicTerms" WHERE id = :termId', { termId }, transaction);
  if (!term) fail(404, 'Семестр не найден');
  return term;
}

async function compile(body, userId, transaction) {
  const { termId, groupId, rules } = body ?? {};
  const name = clean(body?.name);
  if (!validId(termId) || !validId(groupId) || !name || name.length > 100 || !Array.isArray(rules) || !rules.length || rules.length > 10) {
    fail(400, 'Выберите семестр, группу, название и от 1 до 10 правил');
  }
  const term = await readTerm(termId, transaction);
  const holidayRows = await rows('SELECT day, reason FROM "TermExceptions" WHERE "termId" = :termId', { termId }, transaction);
  const official = await holidaysBetween(term.startsOn, term.endsOn);
  // Государственные праздники пропускаются сами; ручные нерабочие дни семестра имеют приоритет.
  const holidays = new Map([...official.holidays.map(({ date, name }) => [date, `Праздник: ${name}`]),
    ...holidayRows.map(({ day, reason }) => [day, reason])]);
  const targets = (await assignments(transaction)).filter((item) => item.groupId === Number(groupId));
  const catalog = await roomCatalog(transaction);
  const meetings = [];
  const entries = [];
  const seen = new Map();
  let number = 0;

  for (const [index, rule] of rules.entries()) {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) fail(400, `Проверьте правило №${index + 1}`);
    const target = validId(rule.courseId) && targets.find((item) => item.courseId === Number(rule.courseId));
    if (!target) fail(400, `Правило №${index + 1}. Выберите курс и назначьте преподавателя группе`);
    if (!validId(rule.roomId)) fail(400, `Правило №${index + 1}. Выберите аудиторию`);
    const room = matchRoom(catalog, rule.roomId);
    const dates = expandRule(rule, term, holidays);
    const base = meetingFields(rule);

    for (const occurrence of dates) {
      if (++number > 600) fail(400, 'В плане больше 600 дат. Сократите период или количество правил');
      const entry = {
        number, rule: index + 1, ...occurrence, title: base.title, durationMinutes: base.durationMinutes,
        subgroup: base.subgroup, room: room.label, courseTitle: target.courseTitle, teacherEmail: target.teacherEmail,
        status: 'ready', details: [],
      };
      entries.push(entry);
      if (occurrence.reason) { entry.status = 'skipped'; entry.details.push(occurrence.reason); continue; }
      if (!occurrence.startsAt) { entry.status = 'invalid'; entry.details.push('В эту дату местное время неоднозначно или не существует'); continue; }
      const meeting = { ...target, ...base, number, startsAt: occurrence.startsAt, roomId: room.id, room: room.label };
      const key = matchKey(meeting);
      if (seen.has(key)) {
        entry.status = 'existing';
        entry.details.push(`Совпадает с правилом №${seen.get(key)}`);
        continue;
      }
      seen.set(key, index + 1);
      const students = base.subgroup === 1 ? target.subgroup1Size : base.subgroup === 2 ? target.subgroup2Size : target.groupSize;
      if (room.capacity && room.capacity < students) entry.details.push(`Вместимость ${room.capacity}, зарегистрировано студентов: ${students}`);
      meetings.push(meeting);
    }
  }

  const report = new Map(entries.map((entry) => [entry.number, entry]));
  for (const conflict of await storedOverlaps(meetings, transaction, null)) {
    const current = report.get(conflict.number);
    if (current.status === 'existing') continue;
    if (conflict.identical) {
      current.status = 'existing';
      current.details = [`Уже есть в журнале · №${conflict.id}`];
      continue;
    }
    const time = DateTime.fromJSDate(conflict.startsAt, { zone: scheduleZone }).toFormat('dd.LL HH:mm');
    current.status = 'conflict';
    current.details.push(conflict.kind === 'closure'
      ? `Аудитория закрыта: «${conflict.title}» · ${time}`
      : `Пересечение по ${conflict.resources.map((key) => resourceLabels[key]).join(', ')} с «${conflict.title}» · ${time} · ${conflict.room}`);
  }

  const planned = meetings.filter(({ number }) => report.get(number).status !== 'existing');
  for (let i = 0; i < planned.length; i++) {
    for (let j = i + 1; j < planned.length; j++) {
      const overlap = sheetConflict(planned[i], planned[j]);
      if (!overlap.length) continue;
      const first = report.get(planned[i].number);
      const second = report.get(planned[j].number);
      for (const [entry, other] of [[first, second], [second, first]]) {
        entry.status = 'conflict';
        entry.details.push(`Пересечение по ${overlap.map((key) => resourceLabels[key]).join(', ')} с правилом №${other.rule} · ${other.day} ${other.time}`);
      }
    }
  }
  entries.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.rule - b.rule);
  const summary = { ready: 0, conflict: 0, skipped: 0, existing: 0, invalid: 0 };
  for (const entry of entries) summary[entry.status]++;
  const ready = planned.filter(({ number }) => report.get(number).status === 'ready');
  const preview = createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify(['schedule-series', userId, name, term, rules, entries, ready])).digest('hex');
  return { termId: Number(termId), groupId: Number(groupId), name, rules, entries, summary, preview, ready, holidaysUnavailable: official.unavailable };
}

module.exports = { readTerm, compile };
