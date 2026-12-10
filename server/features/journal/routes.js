const { createHmac, timingSafeEqual } = require('node:crypto');
const { DateTime } = require('luxon');
const express = require('express');
const { authenticate } = require('../../http/middleware/auth');
const { validId, fail, rows, academicWrite, asAdmin } = require('../academic/store');
const { requireRoom, roomLabel, meetingEnd } = require('../facilities/store');
const { meetingFields, checkConflict, createMeetings, storedOverlaps, conflictMessage } = require('./meetingStore');
const { notifyJournal, notifySchedule } = require('../notifications/store');
const { queueRescheduleMail } = require('../notifications/scheduleMail');

const { studentSchedulePredicate, dashboardForStudent, calendarForStudent } = require('./studentSchedule');
const { scheduleCalendar } = require('./calendar');
const { scheduleZone, parseScheduleInstant } = require('./scheduleTime');
const { calendarDate, cycleWeek } = require('./planning/calendar');
const { holidaysBetween } = require('./planning/holidays');

const router = express.Router();
const attendanceValues = ['present', 'absent', 'late', 'excused'];
const meetingsQuery = `
  SELECT meeting.id, meeting."courseId", meeting."groupId", meeting.title, meeting."startsAt", meeting."durationMinutes",
    meeting."cancelledAt", meeting.subgroup, meeting."seriesId", meeting."roomId", ${roomLabel('room', 'building')} AS room,
    course.title AS "courseTitle", academic_group.name AS "groupName", term.name AS "termName",
    academic_group."leaderId", assignment."teacherId", teacher.email AS "teacherEmail",
    COALESCE(NULLIF(teacher."displayName", ''), teacher.email) AS "teacherName"
  FROM "ClassMeetings" meeting JOIN "Courses" course ON course.id = meeting."courseId"
  JOIN "CampusRooms" room ON room.id = meeting."roomId"
  JOIN "CampusBuildings" building ON building.id = room."buildingId"
  LEFT JOIN "ScheduleSeries" series ON series.id = meeting."seriesId"
  LEFT JOIN "AcademicTerms" term ON term.id = series."termId"
  LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = meeting."groupId"
  LEFT JOIN "TeachingAssignments" assignment ON assignment."groupId" = meeting."groupId" AND assignment."courseId" = meeting."courseId"
  LEFT JOIN "Users" teacher ON teacher.id = assignment."teacherId"
`;

router.use(authenticate);
router.use('/excel', require('./excel/routes'));
router.use('/audit', require('./audit'));
router.use('/planning', require('./planning/routes'));
router.use('/requests', require('./requests'));
router.use('/gradebook', require('./gradebook'));

router.get('/schedule', async (req, res) => {
  const schedule = await rows(`
    SELECT visible.*, :zone AS "scheduleZone", record.attendance, record.grade FROM (${meetingsQuery}) visible
    LEFT JOIN "ClassRecords" record ON record."meetingId" = visible.id AND record."studentId" = :userId
    WHERE record.id IS NOT NULL OR ${studentSchedulePredicate('visible')}
    ORDER BY visible."startsAt", visible.id
  `, { userId: req.user.id, groupId: req.user.groupId, subgroup: req.user.subgroup, zone: scheduleZone });
  return res.set('Cache-Control', 'private, no-store').json({ data: schedule });
});

router.get('/schedule/week', async (req, res) => {
  const day = req.query.week === undefined ? DateTime.now().setZone(scheduleZone) : calendarDate(req.query.week);
  if (day.year < 1900 || day.year > 9998) fail(400, 'Выберите дату с 1900 по 9998 год');
  const week = day.startOf('week');
  const next = week.plus({ weeks: 1 });
  const { id: userId, role, groupId, subgroup } = req.user;
  const meetings = await rows(`
    SELECT visible.id, visible.title, visible."courseTitle", visible."startsAt", visible."durationMinutes",
      visible."cancelledAt", visible."groupId", visible."groupName", visible.subgroup,
      visible."teacherId", visible."teacherName", visible."roomId", visible.room
    FROM (${meetingsQuery}) visible
    WHERE visible."startsAt" > CAST(:from AS timestamptz) - interval '480 minutes'
      AND visible."startsAt" < :to AND ${meetingEnd('visible')} > :from
      AND (:role = 'admin' OR (:role = 'teacher' AND visible."teacherId" = :userId)
        OR (:role = 'student' AND ${studentSchedulePredicate('visible')}))
    ORDER BY visible."startsAt", visible.id
  `, { from: week.toISO(), to: next.toISO(), userId, role, groupId, subgroup });
  const sunday = next.minus({ days: 1 }).toISODate();
  const [[term], { holidays }] = await Promise.all([
    rows(`SELECT name, "startsOn" FROM "AcademicTerms" WHERE "startsOn" <= :sunday AND "endsOn" >= :monday
      ORDER BY "startsOn" DESC LIMIT 1`, { monday: week.toISODate(), sunday }),
    holidaysBetween(week.toISODate(), sunday),
  ]);
  const studyWeek = term ? cycleWeek(week, calendarDate(term.startsOn)) : null;
  res.set('Cache-Control', 'private, no-store').json({ data: {
    week: week.toISODate(), today: DateTime.now().setZone(scheduleZone).toISODate(), zone: scheduleZone, meetings,
    holidays, studyWeek, termName: term?.name ?? null,
  } });
});

function requireStudent(req, _res, next) {
  if (req.user.role !== 'student') fail(403, 'Личный кабинет доступен студенту');
  next();
}

router.get('/dashboard', requireStudent, async (req, res) => {
  res.set('Cache-Control', 'private, no-store').json({ data: await dashboardForStudent(req.user) });
});

router.get('/schedule/calendar.ics', requireStudent, async (req, res) => {
  const meetings = await calendarForStudent(req.user);
  res.set({
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'attachment; filename="semester-schedule.ics"',
    'Cache-Control': 'private, no-store',
  }).send(scheduleCalendar(meetings));
});

router.get('/meetings', async (req, res) => {
  const { id, role, groupId } = req.user;
  const meetings = await rows(`${meetingsQuery}
    WHERE :role = 'admin' OR (:role = 'teacher' AND assignment."teacherId" = :id)
       OR (:role = 'student' AND academic_group.id = :groupId AND academic_group."leaderId" = :id)
    ORDER BY meeting."startsAt", meeting.id
  `, { id, role, groupId });
  return res.json({ data: meetings });
});

async function meetingById(meetingId, transaction) {
  if (!validId(meetingId)) fail(400, 'Некорректный номер занятия');
  const [meeting] = await rows(`${meetingsQuery} WHERE meeting.id = :meetingId`, { meetingId }, transaction);
  if (!meeting) fail(404, 'Занятие не найдено');
  return meeting;
}

function access(actor, meeting) {
  if (actor.role === 'admin') return 'admin';
  if (actor.role === 'teacher' && meeting.teacherId === actor.id) return 'teacher';
  if (actor.role === 'student' && meeting.leaderId === actor.id && actor.groupId === meeting.groupId) return 'leader';
  fail(403, 'У вас нет доступа к журналу этого занятия');
}

function requireAdmin(actor) {
  if (actor.role !== 'admin') fail(403, 'Расписание изменяет администратор');
}

router.get('/meetings/:meetingId', async (req, res) => {
  requireAdmin(req.user);
  res.set('Cache-Control', 'private, no-store').json({ data: await meetingById(req.params.meetingId) });
});

router.post('/meetings', async (req, res) => {
  const { courseId, groupId } = req.body ?? {};
  if (!validId(courseId) || !validId(groupId)) fail(400, 'Выберите курс и группу');
  const fields = meetingFields(req.body);
  const meeting = await academicWrite(req.user.id, async (transaction, actor) => {
    requireAdmin(actor);
    const [assignment] = await rows(`SELECT assignment."teacherId" FROM "TeachingAssignments" assignment
      JOIN "Courses" course ON course.id = assignment."courseId" AND course.status = 'published'
      WHERE assignment."groupId" = :groupId AND assignment."courseId" = :courseId`, { groupId, courseId }, transaction);
    if (!assignment) fail(409, 'Назначьте преподавателя этой группе на опубликованный курс');
    const room = await requireRoom(req.body?.roomId, req.body?.room, transaction);
    const draft = { ...fields, groupId, courseId, roomId: room.id, room: room.label, teacherId: assignment.teacherId };
    await checkConflict(draft, transaction);
    const [created] = await createMeetings([draft], transaction);
    return { id: created.id };
  });
  return res.status(201).json({ data: meeting });
});

router.put('/meetings/:meetingId', async (req, res) => {
  const fields = meetingFields(req.body);
  const meeting = await academicWrite(req.user.id, async (transaction, actor) => {
    requireAdmin(actor);
    const current = await meetingById(req.params.meetingId, transaction);
    const room = await requireRoom(req.body?.roomId, req.body?.room, transaction);
    const subgroup = req.body?.subgroup === undefined ? current.subgroup : fields.subgroup;
    if (subgroup !== null && current.groupId === null) fail(400, 'Для подгруппы требуется учебная группа');
    if (current.title === fields.title && current.roomId === room.id &&
        current.subgroup === subgroup && current.durationMinutes === fields.durationMinutes && current.startsAt.toISOString() === fields.startsAt) {
      return { id: current.id };
    }
    const draft = { ...current, ...fields, subgroup, roomId: room.id, room: room.label };
    if (!current.cancelledAt) await checkConflict(draft, transaction);
    const [updated] = await rows(`UPDATE "ClassMeetings"
      SET title = :title, room = :room, "roomId" = :roomId, "startsAt" = :startsAt, "durationMinutes" = :durationMinutes, subgroup = :subgroup
      WHERE id = :id RETURNING id`, draft, transaction);
    const changedScope = current.subgroup === null || subgroup === null ? { ...current, subgroup: null } : current;
    await notifySchedule(changedScope, 'rescheduled', transaction, subgroup);
    await queueRescheduleMail(current, draft, transaction);
    return updated;
  });
  return res.json({ data: meeting });
});

async function prepareMove(meetingId, destination, user, transaction) {
  const startsAt = parseScheduleInstant(destination);
  const year = startsAt && DateTime.fromISO(startsAt, { zone: scheduleZone }).year;
  if (!startsAt || year < 1900 || year > 9998) fail(400, 'Укажите однозначное время начала пары с 1900 по 9998 год');
  const current = await meetingById(meetingId, transaction);
  if (current.cancelledAt) fail(409, 'Отменённую пару нужно сначала восстановить в журнале');
  if (current.startsAt.toISOString() === startsAt) fail(400, 'Выберите другое время');
  const room = await requireRoom(current.roomId, null, transaction);
  const draft = { ...current, roomId: room.id, room: room.label, startsAt };
  const preview = createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify(['week-move', user.id, user.sessionVersion, current, room.id, startsAt])).digest();
  return { current, draft, preview };
}

router.post('/meetings/:meetingId/move/preview', async (req, res) => {
  requireAdmin(req.user);
  const { draft, preview } = await prepareMove(req.params.meetingId, req.body?.startsAt, req.user);
  const conflicts = await storedOverlaps([draft], undefined, null);
  res.set('Cache-Control', 'private, no-store').json({ data: {
    preview: conflicts.length ? null : preview.toString('hex'),
    startsAt: draft.startsAt,
    conflicts: conflicts.map((conflict) => ({
      id: conflict.id, kind: conflict.kind, startsAt: conflict.startsAt, message: conflictMessage(conflict),
    })),
  } });
});

router.put('/meetings/:meetingId/move', async (req, res) => {
  const expected = req.body?.preview;
  requireAdmin(req.user);
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) fail(400, 'Сначала проверьте перенос');
  const data = await asAdmin(req.user, async (transaction) => {
    const { current, draft, preview } = await prepareMove(req.params.meetingId, req.body?.startsAt, req.user, transaction);
    if (!timingSafeEqual(preview, Buffer.from(expected, 'hex'))) fail(409, 'Пара изменилась. Проверьте перенос ещё раз');
    await checkConflict(draft, transaction);
    const [updated] = await rows(`UPDATE "ClassMeetings" SET "startsAt" = :startsAt, "roomId" = :roomId, room = :room
      WHERE id = :id RETURNING id, "startsAt"`, draft, transaction);
    await notifySchedule(draft, 'rescheduled', transaction);
    await queueRescheduleMail(current, draft, transaction);
    return updated;
  });
  res.json({ data });
});

router.put('/meetings/:meetingId/cancellation', async (req, res) => {
  const { cancelled } = req.body ?? {};
  if (typeof cancelled !== 'boolean') fail(400, 'Укажите статус отмены');
  const meeting = await academicWrite(req.user.id, async (transaction, actor) => {
    requireAdmin(actor);
    const current = await meetingById(req.params.meetingId, transaction);
    if (cancelled === Boolean(current.cancelledAt)) return { id: current.id, cancelledAt: current.cancelledAt };
    if (!cancelled) {
      await requireRoom(current.roomId, null, transaction);
      await checkConflict(current, transaction);
    }
    const [updated] = await rows(`UPDATE "ClassMeetings" SET "cancelledAt" =
      CASE WHEN :cancelled THEN COALESCE("cancelledAt", now()) ELSE NULL END
      WHERE id = :id RETURNING id, "cancelledAt"`, { id: current.id, cancelled }, transaction);
    await notifySchedule(current, cancelled ? 'cancelled' : 'restored', transaction);
    return updated;
  });
  return res.json({ data: meeting });
});

const roster = `
  SELECT student.id AS "studentId", student.email, NULLIF(student."displayName", '') AS name, record.attendance, record.grade, enrollment.id AS "legacyEnrollmentId"
  FROM "Users" student
  LEFT JOIN "ClassRecords" record ON record."meetingId" = :id AND record."studentId" = student.id
  LEFT JOIN "Enrollments" enrollment ON enrollment."userId" = student.id AND enrollment."courseId" = :courseId AND :groupId IS NULL
  WHERE (student.role = 'student' AND ((student."groupId" = :groupId AND (:subgroup IS NULL OR student.subgroup = :subgroup)) OR enrollment.id IS NOT NULL))
     OR (:includeHistory AND record.id IS NOT NULL)
`;

router.get('/meetings/:meetingId/records', async (req, res) => {
  const meeting = await meetingById(req.params.meetingId);
  const permission = access(req.user, meeting);
  const records = await rows(`${roster} ORDER BY COALESCE(NULLIF(student."displayName", ''), student.email)`, { ...meeting, includeHistory: permission !== 'leader' });
  const data = records.map(({ studentId, email, name, attendance, grade }) => permission === 'leader'
    ? { studentId, email, name, attendance } : { studentId, email, name, attendance, grade });
  return res.json({ data: { meeting, permission, records: data } });
});

router.get('/meetings/:meetingId/changes', async (req, res) => {
  const meeting = await meetingById(req.params.meetingId);
  if (access(req.user, meeting) === 'leader') fail(403, 'История оценок доступна преподавателю и администратору');
  const data = await rows(`SELECT change.*, actor.email AS "actorEmail", student.email AS "studentEmail"
    FROM "JournalChanges" change JOIN "Users" actor ON actor.id = change."actorId" JOIN "Users" student ON student.id = change."studentId"
    WHERE change."meetingId" = :id ORDER BY change.id DESC LIMIT 30`, { id: meeting.id });
  return res.json({ data });
});

router.put('/meetings/:meetingId/records/:studentId', async (req, res) => {
  const { meetingId, studentId } = req.params;
  const { attendance, grade } = req.body ?? {};
  if (!validId(studentId) || (attendance !== null && !attendanceValues.includes(attendance))) {
    fail(400, 'Проверьте студента и отметку посещаемости');
  }
  const result = await academicWrite(req.user.id, async (transaction, actor) => {
    const meeting = await meetingById(meetingId, transaction);
    const permission = access(actor, meeting);
    if (meeting.cancelledAt) fail(409, 'Занятие отменено. Сначала восстановите его в расписании');
    const leader = permission === 'leader';
    if (leader && ((attendance !== 'absent' && attendance !== null) || Object.keys(req.body).some((key) => key !== 'attendance'))) {
      fail(403, 'Староста может только поставить или снять отметку «Н»');
    }
    if (!leader && grade !== null && (!Number.isInteger(grade) || grade < 1 || grade > 10)) {
      fail(400, 'Укажите оценку от 1 до 10 или оставьте поле пустым');
    }
    const fields = { ...meeting, studentId, includeHistory: !leader };
    const [record] = await rows(`SELECT * FROM (${roster}) roster WHERE "studentId" = :studentId`, fields, transaction);
    if (!record) fail(404, 'Студент не входит в журнал этого занятия');
    if (leader && record.attendance !== null && record.attendance !== 'absent') {
      fail(409, 'Посещаемость уже отмечена. Исправить её может преподаватель');
    }
    const nextGrade = leader ? record.grade : grade;
    if (record.attendance !== attendance || record.grade !== nextGrade) {
      const changes = { meetingId: meeting.id, studentId, attendance, grade: nextGrade, enrollmentId: record.legacyEnrollmentId };
      await rows(`INSERT INTO "ClassRecords" ("meetingId", "studentId", "enrollmentId", attendance, grade)
        VALUES (:meetingId, :studentId, :enrollmentId, :attendance, :grade)
        ON CONFLICT ("meetingId", "studentId") DO UPDATE SET attendance = EXCLUDED.attendance, grade = EXCLUDED.grade`, changes, transaction);
      await rows(`INSERT INTO "JournalChanges" ("meetingId", "studentId", "actorId", "actorRole", "previousAttendance", "previousGrade", attendance, grade)
        VALUES (:meetingId, :studentId, :actorId, :actorRole, :previousAttendance, :previousGrade, :attendance, :grade)`,
      { ...changes, actorId: actor.id, actorRole: permission, previousAttendance: record.attendance, previousGrade: record.grade }, transaction);
      await notifyJournal(studentId, meeting.id, transaction);
    }
    return leader ? { attendance } : { attendance, grade };
  });
  return res.json({ data: result });
});

module.exports = router;
