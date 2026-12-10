const express = require('express');
const { authenticate } = require('../../http/middleware/auth');
const { fail, rows, validId } = require('../academic/store');

// Публичные страницы людей: базовые сведения видят все вошедшие, успеваемость — сам студент, его преподаватели и администратор.
const router = express.Router();
router.use(authenticate);

const personName = (alias) => `COALESCE(NULLIF(${alias}."displayName", ''), ${alias}.email)`;

async function canSeeProgress(viewer, person) {
  if (viewer.id === person.id || viewer.role === 'admin') return true;
  if (viewer.role !== 'teacher' || !person.groupId) return false;
  const [assignment] = await rows(`SELECT 1 FROM "TeachingAssignments" WHERE "teacherId" = :teacherId AND "groupId" = :groupId LIMIT 1`,
    { teacherId: viewer.id, groupId: person.groupId });
  return Boolean(assignment);
}

router.get('/:userId', async (req, res) => {
  const { userId } = req.params;
  if (!validId(userId)) fail(400, 'Некорректный номер пользователя');
  const [person] = await rows(`
    SELECT person.id, person.email, person.role, person."groupId", person.subgroup, person."createdAt",
      person."displayName", avatar.version AS "avatarVersion", academic_group.name AS "groupName",
      COALESCE(academic_group."leaderId" = person.id, false) AS "isGroupLeader"
    FROM "Users" person
    LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = person."groupId"
    LEFT JOIN "UserAvatars" avatar ON avatar."userId" = person.id
    WHERE person.id = :userId
  `, { userId });
  if (!person) fail(404, 'Пользователь не найден');

  const data = { ...person, classmates: [], teachers: [], teaching: [], progress: null };
  if (person.role === 'student' && person.groupId) {
    [data.classmates, data.teachers] = await Promise.all([
      rows(`SELECT student.id, ${personName('student')} AS name, student.subgroup,
          COALESCE(academic_group."leaderId" = student.id, false) AS "isGroupLeader"
        FROM "Users" student JOIN "AcademicGroups" academic_group ON academic_group.id = student."groupId"
        WHERE student."groupId" = :groupId AND student.role = 'student' ORDER BY name`, person),
      rows(`SELECT teacher.id, ${personName('teacher')} AS name, course.title AS "courseTitle"
        FROM "TeachingAssignments" assignment JOIN "Users" teacher ON teacher.id = assignment."teacherId"
        JOIN "Courses" course ON course.id = assignment."courseId"
        WHERE assignment."groupId" = :groupId ORDER BY course.title`, person),
    ]);
  }
  if (person.role === 'teacher') {
    data.teaching = await rows(`SELECT academic_group.id AS "groupId", academic_group.name AS "groupName", course.title AS "courseTitle"
      FROM "TeachingAssignments" assignment JOIN "AcademicGroups" academic_group ON academic_group.id = assignment."groupId"
      JOIN "Courses" course ON course.id = assignment."courseId"
      WHERE assignment."teacherId" = :id ORDER BY academic_group.name, course.title`, person);
  }
  if (person.role === 'student' && await canSeeProgress(req.user, person)) {
    const [[summary], recent] = await Promise.all([
      rows(`SELECT
          count(*) FILTER (WHERE attendance = 'present')::int AS present,
          count(*) FILTER (WHERE attendance = 'late')::int AS late,
          count(*) FILTER (WHERE attendance = 'absent')::int AS absent,
          count(*) FILTER (WHERE attendance = 'excused')::int AS excused,
          count(grade)::int AS grades,
          round(avg(grade)::numeric, 1)::float AS "averageGrade"
        FROM "ClassRecords" WHERE "studentId" = :id`, person),
      rows(`SELECT record.grade, record.attendance, meeting.id AS "meetingId", meeting.title, meeting."startsAt", course.title AS "courseTitle"
        FROM "ClassRecords" record JOIN "ClassMeetings" meeting ON meeting.id = record."meetingId"
        JOIN "Courses" course ON course.id = meeting."courseId"
        WHERE record."studentId" = :id AND (record.grade IS NOT NULL OR record.attendance IN ('absent', 'late', 'excused'))
        ORDER BY meeting."startsAt" DESC LIMIT 6`, person),
    ]);
    data.progress = { ...summary, recent };
  }
  res.set('Cache-Control', 'private, no-store').json({ data });
});

router.get('/:userId/avatar', async (req, res) => {
  const { userId } = req.params;
  if (!validId(userId)) fail(400, 'Некорректный номер пользователя');
  const [avatar] = await rows('SELECT image FROM "UserAvatars" WHERE "userId" = :userId', { userId });
  if (!avatar) fail(404, 'Фото профиля отсутствует');
  res.set({
    'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  }).send(avatar.image);
});

module.exports = router;
