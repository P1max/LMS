const express = require('express');
const { ForeignKeyConstraintError } = require('sequelize');
const { DateTime } = require('luxon');
const { authenticate, isAdmin } = require('../../http/middleware/auth');
const { asAdmin, fail, rows, validId } = require('../academic/store');
const { clean, roomCatalog, roomLabel, meetingEnd } = require('./store');
const { scheduleZone, parseScheduleInstant } = require('../journal/scheduleTime');

const router = express.Router();
// Справочник и поиск свободных аудиторий открыты преподавателю для заявок на пары, остальное — администратору.
const teacherReads = new Set(['/', '/find-free', '/availability']);
router.use(authenticate, (req, res, next) => {
  if (req.user.role === 'teacher' && req.method === 'GET' && teacherReads.has(req.path)) return next();
  return isAdmin(req, res, next);
});
router.use(require('./merge'));

router.get('/', async (_req, res) => {
  const [buildings, rooms] = await Promise.all([
    rows('SELECT * FROM "CampusBuildings" ORDER BY "legacy", name'),
    roomCatalog(),
  ]);
  res.json({ data: { buildings, rooms: rooms.filter(({ mergedIntoId }) => !mergedIntoId), zone: scheduleZone } });
});

router.post('/buildings', async (req, res) => {
  const name = clean(req.body?.name);
  const address = clean(req.body?.address);
  if (!name || name.length > 80 || address.length > 180) fail(400, 'Проверьте название и адрес корпуса');
  const [building] = await asAdmin(req.user, (transaction) => rows(`
    INSERT INTO "CampusBuildings" (name, address) VALUES (:name, :address)
    ON CONFLICT DO NOTHING RETURNING *
  `, { name, address }, transaction));
  if (!building) fail(409, 'Корпус с таким названием уже есть');
  res.status(201).json({ data: building });
});

router.put('/buildings/:buildingId', async (req, res) => {
  const { buildingId } = req.params;
  const name = clean(req.body?.name);
  const address = clean(req.body?.address);
  if (!validId(buildingId) || !name || name.length > 80 || address.length > 180) fail(400, 'Проверьте название и адрес корпуса');
  const building = await asAdmin(req.user, async (transaction) => {
    if ((await rows('SELECT id FROM "CampusBuildings" WHERE id <> :buildingId AND lower(name) = lower(:name)', { buildingId, name }, transaction)).length) {
      fail(409, 'Корпус с таким названием уже есть');
    }
    const [updated] = await rows(`
      UPDATE "CampusBuildings" SET name = :name, address = :address
      WHERE id = :buildingId AND "legacy" = false RETURNING *
    `, { buildingId, name, address }, transaction);
    if (!updated) fail(404, 'Выберите обычный корпус');
    return updated;
  });
  res.json({ data: building });
});

async function saveRoom(req, res) {
  const { buildingId, capacity = null, enabled = true } = req.body ?? {};
  const { roomId } = req.params;
  const number = clean(req.body?.number);
  const equipment = clean(req.body?.equipment);
  if (!validId(buildingId) || !number || number.length > 80 || equipment.length > 200 || typeof enabled !== 'boolean' ||
      (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 3000)) ||
      (roomId !== undefined && !validId(roomId))) fail(400, 'Проверьте корпус, номер, вместимость и оборудование');
  const fields = { roomId: roomId ?? 0, buildingId, capacity, enabled, number, equipment };
  const data = await asAdmin(req.user, async (transaction) => {
    const [building] = await rows('SELECT "legacy" FROM "CampusBuildings" WHERE id = :buildingId', fields, transaction);
    if (!building || (!roomId && building.legacy)) fail(400, 'Выберите действующий корпус');
    const [same] = await rows(`
      SELECT id FROM "CampusRooms" WHERE "buildingId" = :buildingId AND lower(number) = lower(:number) AND id <> :roomId
    `, fields, transaction);
    if (same) fail(409, 'В этом корпусе уже есть аудитория с таким номером');
    if (roomId && !enabled && (await rows(`
      SELECT id FROM "ClassMeetings" meeting WHERE "roomId" = :roomId AND "cancelledAt" IS NULL AND ${meetingEnd('meeting')} > now()
      LIMIT 1
    `, fields, transaction)).length) fail(409, 'Сначала перенесите или отмените предстоящие пары в этой аудитории');
    const [saved] = roomId ? await rows(`
      UPDATE "CampusRooms" SET "buildingId" = :buildingId, number = :number, capacity = :capacity,
        equipment = :equipment, enabled = :enabled WHERE id = :roomId AND "mergedIntoId" IS NULL RETURNING id
    `, fields, transaction) : await rows(`
      INSERT INTO "CampusRooms" ("buildingId", number, capacity, equipment, enabled)
      VALUES (:buildingId, :number, :capacity, :equipment, :enabled) RETURNING id
    `, fields, transaction);
    if (!saved) fail(404, 'Аудитория не найдена');
    return saved;
  });
  res.status(roomId ? 200 : 201).json({ data });
}

router.post('/rooms', saveRoom);
router.put('/rooms/:roomId', saveRoom);

router.delete('/rooms/:roomId', async (req, res) => {
  const { roomId } = req.params;
  if (!validId(roomId)) fail(400, 'Выберите аудиторию');
  try {
    await asAdmin(req.user, async (transaction) => {
      const [deleted] = await rows(`DELETE FROM "CampusRooms"
        WHERE id = :roomId AND "mergedIntoId" IS NULL RETURNING id`, { roomId }, transaction);
      if (!deleted) fail(404, 'Аудитория не найдена');
    });
  } catch (error) {
    if (error instanceof ForeignKeyConstraintError) {
      fail(409, 'У аудитории есть занятия, закрытия или история объединения');
    }
    throw error;
  }
  res.sendStatus(204);
});

function slotRange(at, minutes) {
  const startsAt = parseScheduleInstant(at);
  if (!startsAt || typeof minutes !== 'string' || !/^\d{1,3}$/.test(minutes) || Number(minutes) < 5 || Number(minutes) > 480) {
    fail(400, 'Проверьте начало и длительность пары');
  }
  const endsAt = new Date(Date.parse(startsAt) + Number(minutes) * 60000).toISOString();
  return { startsAt, endsAt };
}

router.get('/find-free', async (req, res) => {
  const { at, minutes, buildingId, minCapacity } = req.query;
  if ((buildingId !== undefined && !validId(buildingId)) ||
      (minCapacity !== undefined && (!validId(minCapacity) || Number(minCapacity) > 3000))) {
    fail(400, 'Проверьте корпус и вместимость');
  }
  const fields = { ...slotRange(at, minutes), buildingId: buildingId ?? null, minCapacity: minCapacity ?? null };
  const data = await rows(`
    SELECT room.id, room.capacity, room.equipment, ${roomLabel('room', 'building')} AS label
    FROM "CampusRooms" room JOIN "CampusBuildings" building ON building.id = room."buildingId"
    WHERE room.enabled AND (:buildingId IS NULL OR room."buildingId" = :buildingId)
      AND (:minCapacity IS NULL OR room.capacity >= :minCapacity)
      AND NOT EXISTS (
        SELECT 1 FROM "ClassMeetings" meeting WHERE meeting."roomId" = room.id AND meeting."cancelledAt" IS NULL
          AND meeting."startsAt" > CAST(:startsAt AS timestamptz) - interval '480 minutes'
          AND meeting."startsAt" < :endsAt AND ${meetingEnd('meeting')} > :startsAt
      )
      AND NOT EXISTS (
        SELECT 1 FROM "RoomClosures" closure WHERE closure."roomId" = room.id AND closure."cancelledAt" IS NULL
          AND closure."startsAt" < :endsAt AND closure."endsAt" > :startsAt
      )
    ORDER BY building.name, room.number, room.id LIMIT 101
  `, fields);
  res.set('Cache-Control', 'private, no-store').json({ data: { rooms: data.slice(0, 100), truncated: data.length > 100 } });
});

router.get('/availability', async (req, res) => {
  const { date, roomId, at, minutes, exclude } = req.query;
  if (!validId(roomId) || typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) fail(400, 'Выберите аудиторию и дату');
  const day = DateTime.fromISO(date, { zone: scheduleZone });
  if (!day.isValid) fail(400, 'Проверьте дату');
  const [room] = await rows('SELECT id, enabled FROM "CampusRooms" WHERE id = :roomId', { roomId });
  if (!room) fail(404, 'Аудитория не найдена');
  const from = day.toUTC().toISO();
  const until = day.plus({ days: 1 }).toUTC().toISO();
  const entries = await rows(`
    SELECT meeting.id, meeting.title, meeting."startsAt", ${meetingEnd('meeting')} AS "endsAt",
      academic_group.name AS "groupName", teacher.email AS "teacherEmail", 'meeting' AS kind
    FROM "ClassMeetings" meeting
    LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = meeting."groupId"
    LEFT JOIN "TeachingAssignments" assignment ON assignment."groupId" = meeting."groupId" AND assignment."courseId" = meeting."courseId"
    LEFT JOIN "Users" teacher ON teacher.id = assignment."teacherId"
    WHERE meeting."roomId" = :roomId AND meeting."cancelledAt" IS NULL
      AND meeting."startsAt" > CAST(:from AS timestamptz) - interval '480 minutes'
      AND meeting."startsAt" < :until AND ${meetingEnd('meeting')} > :from
    UNION ALL
    SELECT id, reason, "startsAt", "endsAt", NULL, NULL, 'closure' AS kind
    FROM "RoomClosures" WHERE "roomId" = :roomId AND "cancelledAt" IS NULL
      AND "startsAt" < :until AND "endsAt" > :from
    ORDER BY "startsAt", id
  `, { roomId, from, until });

  const endOfService = day.set({ hour: 22 }).toMillis();
  let cursor = day.set({ hour: 8 }).toMillis();
  const free = [];
  if (room.enabled) {
    for (const entry of entries) {
      const start = Math.min(entry.startsAt.getTime(), endOfService);
      if (start > cursor) free.push({ startsAt: new Date(cursor), endsAt: new Date(start) });
      cursor = Math.max(cursor, Math.min(entry.endsAt.getTime(), endOfService));
      if (cursor === endOfService) break;
    }
    if (cursor < endOfService) free.push({ startsAt: new Date(cursor), endsAt: new Date(endOfService) });
  }
  let slot = null;
  if (at !== undefined || minutes !== undefined || exclude !== undefined) {
    const { startsAt, endsAt } = slotRange(at, minutes);
    if (exclude !== undefined && !validId(exclude)) fail(400, 'Проверьте номер занятия');
    const slotStart = Date.parse(startsAt);
    const slotEnd = Date.parse(endsAt);
    if (slotStart < Date.parse(from) || slotStart >= Date.parse(until)) fail(400, 'Начало пары должно относиться к выбранной дате');
    const checked = slotEnd <= Date.parse(until) ? entries : await rows(`
      SELECT meeting.id, meeting.title, 'meeting' AS kind FROM "ClassMeetings" meeting
      WHERE meeting."roomId" = :roomId AND meeting."cancelledAt" IS NULL
        AND meeting."startsAt" < :end AND ${meetingEnd('meeting')} > :startsAt
        AND (:exclude IS NULL OR meeting.id <> :exclude)
      UNION ALL
      SELECT id, reason AS title, 'closure' AS kind FROM "RoomClosures"
      WHERE "roomId" = :roomId AND "cancelledAt" IS NULL AND "startsAt" < :end AND "endsAt" > :startsAt
    `, { roomId, startsAt, end: endsAt, exclude: exclude ?? null });
    const conflict = checked.find((entry) =>
      (entry.kind !== 'meeting' || entry.id !== Number(exclude)) &&
      (!entry.startsAt || (entry.startsAt.getTime() < slotEnd && entry.endsAt.getTime() > slotStart)));
    slot = { available: room.enabled && !conflict, reason: !room.enabled ? 'Аудитория закрыта' : conflict?.title ?? null };
  }
  res.set('Cache-Control', 'private, no-store').json({ data: { entries, free, slot, zone: scheduleZone } });
});

router.post('/rooms/:roomId/closures', async (req, res) => {
  const { roomId } = req.params;
  const startsAt = parseScheduleInstant(req.body?.startsAt);
  const endsAt = parseScheduleInstant(req.body?.endsAt);
  const reason = clean(req.body?.reason);
  if (!validId(roomId) || !startsAt || !endsAt || startsAt >= endsAt || !reason || reason.length > 120) {
    fail(400, 'Укажите период недоступности и причину');
  }
  const fields = { roomId, startsAt, endsAt, reason, actorId: req.user.id };
  const data = await asAdmin(req.user, async (transaction) => {
    const [room] = await rows('SELECT enabled FROM "CampusRooms" WHERE id = :roomId', fields, transaction);
    if (!room?.enabled) fail(400, 'Выберите действующую аудиторию');
    const [conflict] = await rows(`
      SELECT meeting.title FROM "ClassMeetings" meeting WHERE "roomId" = :roomId AND "cancelledAt" IS NULL
        AND meeting."startsAt" > CAST(:startsAt AS timestamptz) - interval '480 minutes'
        AND meeting."startsAt" < :endsAt AND ${meetingEnd('meeting')} > :startsAt
      UNION ALL SELECT reason FROM "RoomClosures"
        WHERE "roomId" = :roomId AND "cancelledAt" IS NULL AND "startsAt" < :endsAt AND "endsAt" > :startsAt
      LIMIT 1
    `, fields, transaction);
    if (conflict) fail(409, `В это время аудитория занята: «${conflict.title}»`);
    const [closure] = await rows(`
      INSERT INTO "RoomClosures" ("roomId", "startsAt", "endsAt", reason, "createdBy")
      VALUES (:roomId, :startsAt, :endsAt, :reason, :actorId) RETURNING id
    `, fields, transaction);
    return closure;
  });
  res.status(201).json({ data });
});

router.delete('/rooms/:roomId/closures/:closureId', async (req, res) => {
  const { roomId, closureId } = req.params;
  if (!validId(roomId) || !validId(closureId)) fail(400, 'Проверьте аудиторию и ограничение');
  await asAdmin(req.user, async (transaction) => {
    const [updated] = await rows(`
      UPDATE "RoomClosures" SET "cancelledAt" = now()
      WHERE id = :closureId AND "roomId" = :roomId AND "cancelledAt" IS NULL RETURNING id
    `, { roomId, closureId }, transaction);
    if (!updated) fail(404, 'Ограничение уже снято');
  });
  res.json({ data: null });
});

module.exports = router;
