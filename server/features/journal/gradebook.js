const express = require('express');
const { validId, fail, rows } = require('../academic/store');
const { scheduleZone } = require('./scheduleTime');

const router = express.Router();

function requireStaff(req, _res, next) {
  if (req.user.role !== 'admin' && req.user.role !== 'teacher') fail(403, 'Ведомость доступна преподавателю и администратору');
  next();
}

const assignments = `
  SELECT assignment."groupId", academic_group.name AS "groupName", assignment."courseId", course.title AS "courseTitle",
    COALESCE(NULLIF(teacher."displayName", ''), teacher.email) AS "teacherName"
  FROM "TeachingAssignments" assignment
  JOIN "AcademicGroups" academic_group ON academic_group.id = assignment."groupId"
  JOIN "Courses" course ON course.id = assignment."courseId"
  JOIN "Users" teacher ON teacher.id = assignment."teacherId"
  WHERE :role = 'admin' OR assignment."teacherId" = :userId
`;

router.use(requireStaff);

// Без параметров — список пар «группа + курс», которые пользователь может открыть.
router.get('/', async (req, res) => {
  const { id: userId, role } = req.user;
  const { groupId, courseId } = req.query;
  if (groupId === undefined && courseId === undefined) {
    const data = await rows(`${assignments} ORDER BY "groupName", "courseTitle"`, { role, userId });
    return res.json({ data });
  }
  if (!validId(groupId) || !validId(courseId)) fail(400, 'Выберите группу и курс');
  const [assignment] = await rows(`SELECT * FROM (${assignments}) visible WHERE "groupId" = :groupId AND "courseId" = :courseId`,
    { role, userId, groupId, courseId });
  if (!assignment) fail(403, 'Эта группа и курс не закреплены за вами');

  const params = { groupId, courseId, zone: scheduleZone }; // столбцы — занятия по сегодняшний день включительно
  const [students, meetings, records] = await Promise.all([
    rows(`SELECT id, email, COALESCE(NULLIF("displayName", ''), email) AS name, subgroup
      FROM "Users" WHERE role = 'student' AND "groupId" = :groupId ORDER BY name`, params),
    rows(`SELECT id, title, "startsAt", subgroup FROM "ClassMeetings"
      WHERE "groupId" = :groupId AND "courseId" = :courseId AND "cancelledAt" IS NULL AND "startsAt" < (date_trunc('day', now() AT TIME ZONE :zone) + interval '1 day') AT TIME ZONE :zone
      ORDER BY "startsAt", id`, params),
    rows(`SELECT record."meetingId", record."studentId", record.attendance, record.grade
      FROM "ClassRecords" record JOIN "ClassMeetings" meeting ON meeting.id = record."meetingId"
      WHERE meeting."groupId" = :groupId AND meeting."courseId" = :courseId AND meeting."cancelledAt" IS NULL`, params),
  ]);
  return res.set('Cache-Control', 'private, no-store').json({ data: { ...assignment, zone: scheduleZone, students, meetings, records } });
});

module.exports = router;
