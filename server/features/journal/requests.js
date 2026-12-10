const express = require('express');
const { validId, fail, rows, academicWrite } = require('../academic/store');
const { clean, requireRoom, roomLabel } = require('../facilities/store');
const { meetingFields, checkConflict, createMeetings } = require('./meetingStore');
const { scheduleZone } = require('./scheduleTime');

// Заявки преподавателей на дополнительные пары: преподаватель предлагает время, администратор решает.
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
  if (!['admin', 'teacher'].includes(req.user.role)) fail(403, 'Заявки на пары доступны преподавателям и администратору');
  next();
}

router.use(staffOnly);

router.get('/', async (req, res) => {
  const data = await rows(`${requestQuery}
    WHERE :role = 'admin' OR request."teacherId" = :userId
    ORDER BY (request.status = 'pending') DESC, request."createdAt" DESC LIMIT 200`, { role: req.user.role, userId: req.user.id });
  res.set('Cache-Control', 'private, no-store').json({ data: { requests: data, zone: scheduleZone } });
});

async function readRequest(requestId, transaction) {
  if (!validId(requestId)) fail(400, 'Некорректный номер заявки');
  const [request] = await rows('SELECT * FROM "ScheduleRequests" WHERE id = :requestId FOR UPDATE', { requestId }, transaction);
  if (!request) fail(404, 'Заявка не найдена');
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
    if (actor.role !== 'teacher') fail(403, 'Заявку отправляет преподаватель');
    const [assignment] = await rows(`SELECT "teacherId" FROM "TeachingAssignments"
      WHERE "groupId" = :groupId AND "courseId" = :courseId AND "teacherId" = :teacherId`,
    { groupId, courseId, teacherId: actor.id }, transaction);
    if (!assignment) fail(403, 'Курс этой группы вам не назначен');
    const room = await requireRoom(req.body?.roomId, null, transaction);
    // Проверяем сразу, чтобы преподаватель не отправлял заведомо занятое время.
    await checkConflict({ ...fields, groupId, courseId, roomId: room.id, teacherId: actor.id }, transaction);
    const [created] = await rows(`INSERT INTO "ScheduleRequests"
      ("teacherId", "groupId", "courseId", title, "startsAt", "durationMinutes", "roomId", subgroup, comment)
      VALUES (:teacherId, :groupId, :courseId, :title, :startsAt, :durationMinutes, :roomId, :subgroup, :comment) RETURNING id`,
    { ...fields, teacherId: actor.id, groupId, courseId, roomId: room.id, comment }, transaction);
    return created;
  });
  res.status(201).json({ data });
});

router.post('/:requestId/approve', async (req, res) => {
  const data = await academicWrite(req.user.id, async (transaction, actor) => {
    if (actor.role !== 'admin') fail(403, 'Заявку рассматривает администратор');
    const request = await readRequest(req.params.requestId, transaction);
    if (request.status !== 'pending') fail(409, 'Заявка уже рассмотрена');
    const [assignment] = await rows(`SELECT assignment."teacherId" FROM "TeachingAssignments" assignment
      JOIN "Courses" course ON course.id = assignment."courseId" AND course.status = 'published'
      WHERE assignment."groupId" = :groupId AND assignment."courseId" = :courseId`, request, transaction);
    if (!assignment) fail(409, 'Назначение группы и курса изменилось или курс не опубликован');
    const room = await requireRoom(request.roomId, null, transaction);
    const draft = {
      courseId: request.courseId, groupId: request.groupId, title: request.title, startsAt: request.startsAt.toISOString(),
      durationMinutes: request.durationMinutes, subgroup: request.subgroup, roomId: room.id, room: room.label,
      teacherId: assignment.teacherId, seriesId: null,
    };
    await checkConflict(draft, transaction);
    const [meeting] = await createMeetings([draft], transaction);
    await rows(`UPDATE "ScheduleRequests" SET status = 'approved', "meetingId" = :meetingId, "decidedBy" = :actorId,
      "decidedAt" = now(), "decisionNote" = :note WHERE id = :id`,
    { id: request.id, meetingId: meeting.id, actorId: actor.id, note: clean(req.body?.note).slice(0, 300) }, transaction);
    return { id: request.id, meetingId: meeting.id };
  });
  res.json({ data });
});

router.post('/:requestId/reject', async (req, res) => {
  const note = clean(req.body?.note);
  if (!note || note.length > 300) fail(400, 'Укажите причину отказа до 300 символов');
  const data = await academicWrite(req.user.id, async (transaction, actor) => {
    if (actor.role !== 'admin') fail(403, 'Заявку рассматривает администратор');
    const request = await readRequest(req.params.requestId, transaction);
    if (request.status !== 'pending') fail(409, 'Заявка уже рассмотрена');
    await rows(`UPDATE "ScheduleRequests" SET status = 'rejected', "decidedBy" = :actorId, "decidedAt" = now(),
      "decisionNote" = :note WHERE id = :id`, { id: request.id, actorId: actor.id, note }, transaction);
    return { id: request.id };
  });
  res.json({ data });
});

router.delete('/:requestId', async (req, res) => {
  await academicWrite(req.user.id, async (transaction, actor) => {
    const request = await readRequest(req.params.requestId, transaction);
    if (request.teacherId !== actor.id) fail(403, 'Отозвать можно только свою заявку');
    if (request.status !== 'pending') fail(409, 'Заявка уже рассмотрена');
    await rows(`UPDATE "ScheduleRequests" SET status = 'withdrawn', "decidedAt" = now() WHERE id = :id`, request, transaction);
  });
  res.sendStatus(204);
});

module.exports = router;
