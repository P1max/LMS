const express = require('express');
const { validId, fail, rows, academicWrite } = require('../academic/store');
const { clean, requireRoom, roomLabel } = require('../facilities/store');
const { meetingFields, checkConflict, createMeetings } = require('./meetingStore');
const { scheduleZone } = require('./scheduleTime');
const { notifySchedule } = require('../notifications/store');

// Бронирование дополнительных пар: преподаватель сам занимает свободную аудиторию — кто первый, того и время.
const router = express.Router();

const requestQuery = `
  SELECT request.*, course.title AS "courseTitle", academic_group.name AS "groupName",
    ${roomLabel('room', 'building')} AS room,
    COALESCE(NULLIF(teacher."displayName", ''), teacher.email) AS "teacherName",
    COALESCE(NULLIF(decider."displayName", ''), decider.email) AS "decidedByName"
  FROM "ScheduleRequests" request
  JOIN "Courses" course ON course.id = request."courseId"
  JOIN "AcademicGroups" academic_group ON academic_group.id = request."groupId"
  JOIN "CampusRooms" room ON room.id = request."roomId"
  JOIN "CampusBuildings" building ON building.id = room."buildingId"
  JOIN "Users" teacher ON teacher.id = request."teacherId"
  LEFT JOIN "Users" decider ON decider.id = request."decidedBy"
`;

function staffOnly(req, _res, next) {
  if (!['admin', 'teacher'].includes(req.user.role)) fail(403, 'Бронирование доступно преподавателям и администратору');
  next();
}

router.use(staffOnly);

router.get('/', async (req, res) => {
  const data = await rows(`${requestQuery}
    WHERE :role = 'admin' OR request."teacherId" = :userId
    ORDER BY request."startsAt" DESC LIMIT 200`, { role: req.user.role, userId: req.user.id });
  res.set('Cache-Control', 'private, no-store').json({ data: { requests: data, zone: scheduleZone } });
});

async function readRequest(requestId, transaction) {
  if (!validId(requestId)) fail(400, 'Некорректный номер брони');
  const [request] = await rows('SELECT * FROM "ScheduleRequests" WHERE id = :requestId FOR UPDATE', { requestId }, transaction);
  if (!request) fail(404, 'Бронь не найдена');
  return request;
}

router.post('/', async (req, res) => {
  const { courseId, groupId } = req.body ?? {};
  if (!validId(courseId) || !validId(groupId)) fail(400, 'Выберите группу и курс');
  const fields = meetingFields(req.body);
  const comment = clean(req.body?.comment);
  if (comment.length > 300) fail(400, 'Комментарий — до 300 символов');
  if (Date.parse(fields.startsAt) < Date.now()) fail(400, 'Выберите время в будущем');
  const data = await academicWrite(req.user.id, async (transaction, actor) => {
    if (actor.role !== 'teacher') fail(403, 'Бронирует пару преподаватель');
    const [assignment] = await rows(`SELECT "teacherId" FROM "TeachingAssignments"
      WHERE "groupId" = :groupId AND "courseId" = :courseId AND "teacherId" = :teacherId`,
    { groupId, courseId, teacherId: actor.id }, transaction);
    if (!assignment) fail(403, 'Курс этой группы вам не назначен');
    const room = await requireRoom(req.body?.roomId, null, transaction);
    // academicWrite выполняет записи по очереди, поэтому два преподавателя не займут одно время:
    // второй получит конфликт и выберет другую аудиторию.
    const draft = { ...fields, groupId: Number(groupId), courseId: Number(courseId), roomId: room.id, room: room.label, teacherId: actor.id, seriesId: null };
    await checkConflict(draft, transaction);
    const [meeting] = await createMeetings([draft], transaction);
    const [created] = await rows(`INSERT INTO "ScheduleRequests"
      ("teacherId", "groupId", "courseId", title, "startsAt", "durationMinutes", "roomId", subgroup, comment,
       status, "meetingId", "decidedBy", "decidedAt")
      VALUES (:teacherId, :groupId, :courseId, :title, :startsAt, :durationMinutes, :roomId, :subgroup, :comment,
       'approved', :meetingId, :teacherId, now()) RETURNING id, "meetingId"`,
    { ...fields, teacherId: actor.id, groupId, courseId, roomId: room.id, comment, meetingId: meeting.id }, transaction);
    return created;
  });
  res.status(201).json({ data });
});

// Отмена своей брони (админ может отменить любую): будущая пара отменяется, студенты получают уведомление.
router.delete('/:requestId', async (req, res) => {
  if (!validId(req.params.requestId)) fail(400, 'Некорректный номер брони');
  await academicWrite(req.user.id, async (transaction, actor) => {
    const request = await readRequest(req.params.requestId, transaction);
    if (request.teacherId !== actor.id && actor.role !== 'admin') fail(403, 'Отменить можно только свою бронь');
    if (request.status !== 'approved' || !request.meetingId) fail(409, 'Эта бронь уже отменена');
    if (request.startsAt.getTime() < Date.now()) fail(409, 'Прошедшую пару отменить нельзя');
    const [meeting] = await rows(`UPDATE "ClassMeetings" SET "cancelledAt" = COALESCE("cancelledAt", now())
      WHERE id = :meetingId RETURNING *`, request, transaction);
    if (meeting) await notifySchedule(meeting, 'cancelled', transaction);
    await rows(`UPDATE "ScheduleRequests" SET status = 'withdrawn', "decidedAt" = now() WHERE id = :id`, request, transaction);
  });
  res.sendStatus(204);
});

module.exports = router;
