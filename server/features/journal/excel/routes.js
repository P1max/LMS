const express = require('express');
const { DateTime } = require('luxon');
const { isAdmin } = require('../../../http/middleware/auth');
const { asAdmin, fail, validId } = require('../../academic/store');
const { roomCatalog } = require('../../facilities/store');
const { createMeetings } = require('../meetingStore');
const { MIME, MAX_ROWS, zone, readSchedule, writeSchedule } = require('./workbook');
const { assignments, exportedMeetings, analyze } = require('./plan');

const router = express.Router();
const upload = express.raw({ type: [MIME, 'application/octet-stream'], limit: '2mb', inflate: false });
router.use(isAdmin);

async function sendWorkbook(res, filename, meetings) {
  const [assigned, rooms] = await Promise.all([assignments(), roomCatalog()]);
  const buffer = await writeSchedule(meetings, assigned, rooms);
  res.set({
    'Content-Type': MIME,
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'private, no-store',
  }).send(buffer);
}

router.get('/options', (_req, res) => res.json({ data: { zone, maxRows: MAX_ROWS } }));
router.get('/template', (_req, res) => sendWorkbook(res, 'semester-schedule-template.xlsx', []));

function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) fail(400, 'Укажите дату в формате ГГГГ-ММ-ДД');
  const result = DateTime.fromISO(value, { zone });
  if (!result.isValid) fail(400, 'Проверьте дату периода');
  return result;
}

router.get('/export', async (req, res) => {
  const start = DateTime.now().setZone(zone).startOf('day');
  const from = req.query.from === undefined ? start : parseDate(req.query.from);
  const end = req.query.to === undefined ? from.plus({ days: 30 }) : parseDate(req.query.to);
  if (end < from || end.diff(from, 'days').days > 365) fail(400, 'Выберите период до 366 дней');
  if (req.query.groupId !== undefined && !validId(req.query.groupId)) fail(400, 'Проверьте учебную группу');
  const meetings = await exportedMeetings(from.toUTC().toISO(), end.plus({ days: 1 }).toUTC().toISO(), req.query.groupId ?? null);
  if (meetings.length > 5000) fail(400, 'Найдено больше 5000 занятий. Сократите период или выберите группу');
  await sendWorkbook(res, 'semester-schedule.xlsx', meetings);
});

router.post('/preview', upload, async (req, res) => {
  const { entries, summary, preview } = await analyze(await readSchedule(req.body), req.user.id);
  res.json({ data: { entries, summary, preview, zone } });
});

router.post('/import', upload, async (req, res) => {
  const expected = req.get('X-Schedule-Preview');
  if (!expected || !/^[a-f0-9]{64}$/.test(expected)) fail(400, 'Сначала проверьте файл');
  const drafts = await readSchedule(req.body);
  const added = await asAdmin(req.user, async (transaction) => {
    const { summary, ready, preview } = await analyze(drafts, req.user.id, transaction);
    if (summary.invalid || summary.conflict || (ready.length && expected !== preview)) {
      fail(409, 'Файл, назначения или расписание изменились. Проверьте файл ещё раз');
    }
    return ready.length ? (await createMeetings(ready, transaction)).length : 0;
  });
  res.json({ data: { added } });
});

module.exports = router;
