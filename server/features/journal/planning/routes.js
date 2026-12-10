const express = require('express');
const { isAdmin } = require('../../../http/middleware/auth');
const { asAdmin, rows, validId, fail } = require('../../academic/store');
const { clean } = require('../../facilities/store');
const { scheduleZone } = require('../scheduleTime');
const { createMeetings } = require('../meetingStore');
const { notifyNewMeetings } = require('../../notifications/store');
const { calendarDate } = require('./calendar');
const { readTerm, compile } = require('./series');
const { publicHolidays } = require('./holidays');

const router = express.Router();
router.use(isAdmin);

router.get('/', async (_req, res) => {
  const [terms, exceptions] = await Promise.all([
    rows('SELECT * FROM "AcademicTerms" ORDER BY "startsOn" DESC, id DESC'),
    rows('SELECT * FROM "TermExceptions" ORDER BY day'),
  ]);
  res.set('Cache-Control', 'private, no-store').json({ data: { terms, exceptions, zone: scheduleZone } });
});

async function saveTerm(req, res) {
  const name = clean(req.body?.name);
  const startsOn = calendarDate(req.body?.startsOn);
  const endsOn = calendarDate(req.body?.endsOn);
  const { termId } = req.params;
  if ((termId !== undefined && !validId(termId)) || !name || name.length > 100 ||
      endsOn < startsOn || endsOn.diff(startsOn, 'days').days > 365) fail(400, 'Введите название и период семестра до 366 дней');
  const fields = { id: termId ?? 0, name, startsOn: startsOn.toISODate(), endsOn: endsOn.toISODate() };
  const data = await asAdmin(req.user, async (transaction) => {
    if ((await rows('SELECT id FROM "AcademicTerms" WHERE lower(name) = lower(:name) AND id <> :id', fields, transaction)).length) {
      fail(409, 'Семестр с таким названием уже существует');
    }
    if (!termId) {
      const [created] = await rows(`INSERT INTO "AcademicTerms" (name, "startsOn", "endsOn")
        VALUES (:name, :startsOn, :endsOn) RETURNING *`, fields, transaction);
      return created;
    }
    const current = await readTerm(termId, transaction);
    if (fields.startsOn !== current.startsOn || fields.endsOn !== current.endsOn) {
      if ((await rows('SELECT id FROM "ScheduleSeries" WHERE "termId" = :id LIMIT 1', fields, transaction)).length) {
        fail(409, 'Даты семестра зафиксированы: в нём уже есть повторяющиеся пары');
      }
      if ((await rows(`SELECT day FROM "TermExceptions" WHERE "termId" = :id AND (day < :startsOn OR day > :endsOn) LIMIT 1`,
        fields, transaction)).length) fail(409, 'Сначала удалите исключения за пределами нового периода');
    }
    const [updated] = await rows(`UPDATE "AcademicTerms" SET name = :name, "startsOn" = :startsOn, "endsOn" = :endsOn
      WHERE id = :id RETURNING *`, fields, transaction);
    return updated;
  });
  res.status(termId ? 200 : 201).json({ data });
}

router.post('/terms', saveTerm);
router.put('/terms/:termId', saveTerm);

router.put('/terms/:termId/exceptions/:day', async (req, res) => {
  const { termId, day } = req.params;
  const reason = clean(req.body?.reason);
  if (!validId(termId) || !reason || reason.length > 120) fail(400, 'Выберите семестр и укажите причину пропуска');
  calendarDate(day);
  await asAdmin(req.user, async (transaction) => {
    const term = await readTerm(termId, transaction);
    if (day < term.startsOn || day > term.endsOn) fail(400, 'Дата должна входить в семестр');
    await rows(`INSERT INTO "TermExceptions" ("termId", day, reason) VALUES (:termId, :day, :reason)
      ON CONFLICT ("termId", day) DO UPDATE SET reason = EXCLUDED.reason`, { termId, day, reason }, transaction);
  });
  res.json({ data: null });
});

async function termHolidays(term, country) {
  const firstYear = Number(term.startsOn.slice(0, 4));
  const lastYear = Number(term.endsOn.slice(0, 4));
  const years = lastYear > firstYear ? [firstYear, lastYear] : [firstYear];
  const holidays = (await Promise.all(years.map((year) => publicHolidays(year, country)))).flat();
  return holidays.filter(({ date }) => date >= term.startsOn && date <= term.endsOn);
}

router.get('/terms/:termId/holidays', async (req, res) => {
  const { termId } = req.params;
  const country = typeof req.query.country === 'string' ? req.query.country.toUpperCase() : 'BY';
  if (!validId(termId)) fail(400, 'Выберите семестр');
  const term = await readTerm(termId);
  const [holidays, existing] = await Promise.all([
    termHolidays(term, country),
    rows('SELECT day FROM "TermExceptions" WHERE "termId" = :termId', { termId }),
  ]);
  const added = new Set(existing.map(({ day }) => day));
  res.json({ data: { country, holidays: holidays.map((holiday) => ({ ...holiday, added: added.has(holiday.date) })) } });
});

router.post('/terms/:termId/holidays', async (req, res) => {
  const { termId } = req.params;
  const { days } = req.body ?? {};
  const country = typeof req.body?.country === 'string' ? req.body.country.toUpperCase() : 'BY';
  if (!validId(termId) || !Array.isArray(days) || !days.length || days.length > 40) fail(400, 'Выберите праздники для добавления');
  const term = await readTerm(termId);
  const holidays = new Map((await termHolidays(term, country)).map(({ date, name }) => [date, name]));
  if (days.some((day) => !holidays.has(day))) fail(400, 'Выбранная дата не найдена среди праздников семестра');
  await asAdmin(req.user, (transaction) => rows(`INSERT INTO "TermExceptions" ("termId", day, reason)
    SELECT :termId, day, reason FROM jsonb_to_recordset(CAST(:items AS jsonb)) item(day date, reason text)
    ON CONFLICT ("termId", day) DO NOTHING`,
  { termId, items: JSON.stringify(days.map((day) => ({ day, reason: holidays.get(day) }))) }, transaction));
  res.status(201).json({ data: { added: days.length } });
});

router.delete('/terms/:termId/exceptions/:day', async (req, res) => {
  const { termId, day } = req.params;
  if (!validId(termId)) fail(400, 'Выберите семестр');
  calendarDate(day);
  await asAdmin(req.user, (transaction) => rows('DELETE FROM "TermExceptions" WHERE "termId" = :termId AND day = :day',
    { termId, day }, transaction));
  res.json({ data: null });
});

router.get('/series', async (req, res) => {
  const { termId } = req.query;
  if (!validId(termId)) fail(400, 'Выберите семестр');
  const data = await rows(`
    SELECT series.id, series.name, series."createdAt", academic_group.name AS "groupName",
      count(meeting.id)::int AS total,
      count(meeting.id) FILTER (WHERE meeting."startsAt" > now() AND meeting."cancelledAt" IS NULL)::int AS upcoming
    FROM "ScheduleSeries" series JOIN "AcademicGroups" academic_group ON academic_group.id = series."groupId"
    LEFT JOIN "ClassMeetings" meeting ON meeting."seriesId" = series.id
    WHERE series."termId" = :termId
    GROUP BY series.id, academic_group.name ORDER BY series.id DESC LIMIT 100
  `, { termId });
  res.json({ data });
});

router.post('/series/preview', async (req, res) => {
  const { entries, summary, preview } = await compile(req.body, req.user.id);
  res.set('Cache-Control', 'private, no-store').json({ data: { entries, summary, preview, zone: scheduleZone } });
});

router.post('/series', async (req, res) => {
  const expected = req.body?.preview;
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) fail(400, 'Сначала проверьте даты');
  const data = await asAdmin(req.user, async (transaction) => {
    const plan = await compile(req.body, req.user.id, transaction);
    if (plan.preview !== expected || plan.summary.invalid || plan.summary.conflict || !plan.ready.length) {
      fail(409, 'Расписание или план изменились. Проверьте даты ещё раз');
    }
    const [series] = await rows(`INSERT INTO "ScheduleSeries" ("termId", "groupId", name, rules, "createdBy")
      VALUES (:termId, :groupId, :name, CAST(:rules AS jsonb), :actorId) RETURNING id`,
    { termId: plan.termId, groupId: plan.groupId, name: plan.name, rules: JSON.stringify(plan.rules), actorId: req.user.id }, transaction);
    const added = await createMeetings(plan.ready.map((meeting) => ({ ...meeting, seriesId: series.id })), transaction);
    return { id: series.id, count: added.length };
  });
  res.status(201).json({ data });
});

router.post('/series/:seriesId/cancel-upcoming', async (req, res) => {
  const { seriesId } = req.params;
  if (!validId(seriesId)) fail(400, 'Проверьте номер набора пар');
  const cancelled = await asAdmin(req.user, async (transaction) => {
    const meetings = await rows(`UPDATE "ClassMeetings" SET "cancelledAt" = now()
      WHERE "seriesId" = :seriesId AND "startsAt" > now() AND "cancelledAt" IS NULL
      RETURNING id, "groupId", subgroup`, { seriesId }, transaction);
    if (meetings.length) await notifyNewMeetings(meetings, transaction, 'cancelled');
    return meetings.length;
  });
  res.json({ data: { cancelled } });
});

module.exports = router;
