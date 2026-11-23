const express = require('express');
const { authenticate } = require('../../middleware/auth');
const { validId, fail, rows, academicWrite } = require('../academic/store');
const { notifyJournal, notifySchedule } = require('../notifications/store');

const { studentSchedulePredicate, dashboardForStudent, calendarForStudent } = require('./studentSchedule');
const { scheduleCalendar } = require('./calendar');

const router = express.Router();
const attendanceValues = ['present', 'absent', 'late', 'excused'];
const cleanText = (value) => typeof value === 'string' ? value.trim() : '';
const meetingsQuery = `
  SELECT meeting.*, course.title AS "courseTitle", academic_group.name AS "groupName",
    academic_group."leaderId", assignment."teacherId", teacher.email AS "teacherEmail"
  FROM "ClassMeetings" meeting JOIN "Courses" course ON course.id = meeting."courseId"
  LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = meeting."groupId"
  LEFT JOIN "TeachingAssignments" assignment ON assignment."groupId" = meeting."groupId" AND assignment."courseId" = meeting."courseId"
  LEFT JOIN "Users" teacher ON teacher.id = assignment."teacherId"
`;

router.use(authenticate);

router.get('/schedule', async (req, res) => {
  const schedule = await rows(`
    SELECT visible.*, record.attendance, record.grade FROM (${meetingsQuery}) visible
    LEFT JOIN "ClassRecords" record ON record."meetingId" = visible.id AND record."studentId" = :userId
    WHERE record.id IS NOT NULL OR ${studentSchedulePredicate('visible')}
    ORDER BY visible."startsAt", visible.id
  `, { userId: req.user.id, groupId: req.user.groupId });
  return res.json({ data: schedule });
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

function meetingFields(body = {}) {
  const { startsAt, durationMinutes } = body ?? {};
  const title = cleanText(body?.title);
  const room = cleanText(body?.room);
  if (!title || title.length > 120 || !room || room.length > 80 ||
      typeof startsAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(startsAt) ||
      !Number.isFinite(Date.parse(startsAt)) || new Date(startsAt).toISOString() !== startsAt ||
      !Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
    fail(400, 'Проверьте тему, дату, место и длительность от 5 до 480 минут');
  }
  return { title, room, startsAt, durationMinutes };
}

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

async function checkConflict(meeting, transaction) {
  const [conflict] = await rows(`
    SELECT other.title, other."groupId", other.room, assigned."teacherId"
    FROM "ClassMeetings" other LEFT JOIN "TeachingAssignments" assigned
      ON assigned."groupId" = other."groupId" AND assigned."courseId" = other."courseId"
    WHERE other.id <> :id AND other."cancelledAt" IS NULL
      AND other."startsAt" < CAST(:startsAt AS timestamptz) + make_interval(mins => :durationMinutes)
      AND CAST(:startsAt AS timestamptz) < other."startsAt" + make_interval(mins => other."durationMinutes")
      AND (other."groupId" = :groupId OR lower(other.room) = lower(:room) OR assigned."teacherId" = :teacherId)
    ORDER BY other."startsAt" LIMIT 1
  `, meeting, transaction);
  if (!conflict) return;
  const source = conflict.groupId === meeting.groupId && meeting.groupId !== null ? 'группе' :
    conflict.room.toLowerCase() === meeting.room.toLowerCase() ? 'аудитории' : 'преподавателю';
  fail(409, `Пересечение по ${source} с занятием «${conflict.title}»`);
}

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
    await checkConflict({ ...fields, id: 0, groupId: Number(groupId), teacherId: assignment.teacherId }, transaction);
    const [created] = await rows(`INSERT INTO "ClassMeetings" ("courseId", "groupId", title, "startsAt", "durationMinutes", room)
      VALUES (:courseId, :groupId, :title, :startsAt, :durationMinutes, :room) RETURNING id`,
    { ...fields, groupId, courseId }, transaction);
    await notifySchedule({ id: created.id, groupId, courseId }, 'scheduled', transaction);
    return created;
  });
  return res.status(201).json({ data: meeting });
});

router.put('/meetings/:meetingId', async (req, res) => {
  const fields = meetingFields(req.body);
  const meeting = await academicWrite(req.user.id, async (transaction, actor) => {
    requireAdmin(actor);
    const current = await meetingById(req.params.meetingId, transaction);
    if (current.title === fields.title && current.room === fields.room &&
        current.durationMinutes === fields.durationMinutes && current.startsAt.toISOString() === fields.startsAt) {
      return { id: current.id };
    }
    if (!current.cancelledAt) await checkConflict({ ...current, ...fields }, transaction);
    const [updated] = await rows(`UPDATE "ClassMeetings"
      SET title = :title, room = :room, "startsAt" = :startsAt, "durationMinutes" = :durationMinutes
      WHERE id = :id RETURNING id`, { ...fields, id: current.id }, transaction);
    await notifySchedule(current, 'rescheduled', transaction);
    return updated;
  });
  return res.json({ data: meeting });
});

router.put('/meetings/:meetingId/cancellation', async (req, res) => {
  const { cancelled } = req.body ?? {};
  if (typeof cancelled !== 'boolean') fail(400, 'Укажите статус отмены');
  const meeting = await academicWrite(req.user.id, async (transaction, actor) => {
    requireAdmin(actor);
    const current = await meetingById(req.params.meetingId, transaction);
    if (cancelled === Boolean(current.cancelledAt)) return { id: current.id, cancelledAt: current.cancelledAt };
    if (!cancelled) await checkConflict(current, transaction);
    const [updated] = await rows(`UPDATE "ClassMeetings" SET "cancelledAt" =
      CASE WHEN :cancelled THEN COALESCE("cancelledAt", now()) ELSE NULL END
      WHERE id = :id RETURNING id, "cancelledAt"`, { id: current.id, cancelled }, transaction);
    await notifySchedule(current, cancelled ? 'cancelled' : 'restored', transaction);
    return updated;
  });
  return res.json({ data: meeting });
});

const roster = `
  SELECT student.id AS "studentId", student.email, record.attendance, record.grade, enrollment.id AS "legacyEnrollmentId"
  FROM "Users" student
  LEFT JOIN "ClassRecords" record ON record."meetingId" = :id AND record."studentId" = student.id
  LEFT JOIN "Enrollments" enrollment ON enrollment."userId" = student.id AND enrollment."courseId" = :courseId AND :groupId IS NULL
  WHERE (student.role = 'student' AND (student."groupId" = :groupId OR enrollment.id IS NOT NULL))
     OR (:includeHistory AND record.id IS NOT NULL)
`;

router.get('/meetings/:meetingId/records', async (req, res) => {
  const meeting = await meetingById(req.params.meetingId);
  const permission = access(req.user, meeting);
  const records = await rows(`${roster} ORDER BY student.email`, { ...meeting, includeHistory: permission !== 'leader' });
  const data = records.map(({ studentId, email, attendance, grade }) => permission === 'leader'
    ? { studentId, email, attendance } : { studentId, email, attendance, grade });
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
    if (leader && (attendance !== 'absent' || Object.keys(req.body).some((key) => key !== 'attendance'))) {
      fail(403, 'Староста может поставить только отметку «Н»');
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
