const express = require('express');
const { sequelize } = require('../../models');
const { authenticate, isAdmin } = require('../../middleware/auth');

const router = express.Router();
const attendanceValues = ['present', 'absent', 'late', 'excused'];
const validId = (value) => (typeof value === 'string' || typeof value === 'number') &&
  /^\d{1,10}$/.test(value) && Number(value) > 0 && Number(value) <= 2147483647;
const cleanText = (value) => typeof value === 'string' ? value.trim() : '';

router.use(authenticate);

router.get('/schedule', async (req, res) => {
  const [rows] = await sequelize.query(`
    SELECT meeting.*, course.title AS "courseTitle", record.attendance, record.grade
    FROM "Enrollments" enrollment
    JOIN "Courses" course ON course.id = enrollment."courseId"
    JOIN "ClassMeetings" meeting ON meeting."courseId" = course.id
    LEFT JOIN "ClassRecords" record ON record."meetingId" = meeting.id AND record."enrollmentId" = enrollment.id
    WHERE enrollment."userId" = :userId
    ORDER BY meeting."startsAt" ASC, meeting.id ASC
  `, { replacements: { userId: req.user.id } });
  return res.json({ data: rows });
});

router.use(isAdmin);

router.get('/meetings', async (_req, res) => {
  const [rows] = await sequelize.query(`
    SELECT meeting.*, course.title AS "courseTitle"
    FROM "ClassMeetings" meeting JOIN "Courses" course ON course.id = meeting."courseId"
    ORDER BY meeting."startsAt" ASC, meeting.id ASC
  `);
  return res.json({ data: rows });
});

router.post('/meetings', async (req, res) => {
  const { courseId, startsAt, durationMinutes } = req.body ?? {};
  const title = cleanText(req.body?.title);
  const room = cleanText(req.body?.room);
  if (!validId(courseId) || !title || title.length > 120 || !room || room.length > 80 ||
      typeof startsAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(startsAt) ||
      !Number.isFinite(Date.parse(startsAt)) || new Date(startsAt).toISOString() !== startsAt ||
      !Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
    return res.status(400).json({ error: 'Проверьте курс, тему, дату, место и длительность от 5 до 480 минут' });
  }
  const [rows] = await sequelize.query(`
    INSERT INTO "ClassMeetings" ("courseId", title, "startsAt", "durationMinutes", room)
    SELECT id, :title, :startsAt, :durationMinutes, :room FROM "Courses" WHERE id = :courseId AND status = 'published'
    ON CONFLICT ("courseId", "startsAt") DO NOTHING RETURNING id
  `, { replacements: { courseId, title, startsAt, durationMinutes, room } });
  if (!rows.length) return res.status(409).json({ error: 'Курс не опубликован или на это время уже назначено занятие' });
  return res.status(201).json({ data: rows[0] });
});

router.param('meetingId', async (req, res, next, id) => {
  if (!validId(id)) return res.status(400).json({ error: 'Некорректный номер занятия' });
  const [rows] = await sequelize.query('SELECT id FROM "ClassMeetings" WHERE id = :id', { replacements: { id } });
  if (!rows.length) return res.status(404).json({ error: 'Занятие не найдено' });
  return next();
});

router.get('/meetings/:meetingId/records', async (req, res) => {
  const [rows] = await sequelize.query(`
    SELECT enrollment.id AS "enrollmentId", student.email, record.attendance, record.grade
    FROM "ClassMeetings" meeting
    JOIN "Enrollments" enrollment ON enrollment."courseId" = meeting."courseId"
    JOIN "Users" student ON student.id = enrollment."userId"
    LEFT JOIN "ClassRecords" record ON record."meetingId" = meeting.id AND record."enrollmentId" = enrollment.id
    WHERE meeting.id = :meetingId ORDER BY student.email
  `, { replacements: { meetingId: req.params.meetingId } });
  return res.json({ data: rows });
});

router.put('/meetings/:meetingId/records/:enrollmentId', async (req, res) => {
  const { meetingId, enrollmentId } = req.params;
  const { attendance, grade } = req.body ?? {};
  if (!validId(enrollmentId) || (attendance !== null && !attendanceValues.includes(attendance)) ||
      (grade !== null && (!Number.isInteger(grade) || grade < 1 || grade > 10))) {
    return res.status(400).json({ error: 'Выберите посещаемость и укажите оценку от 1 до 10 или оставьте поле пустым' });
  }
  const [rows] = await sequelize.query(`
    INSERT INTO "ClassRecords" ("meetingId", "enrollmentId", attendance, grade)
    SELECT meeting.id, enrollment.id, :attendance, :grade
    FROM "ClassMeetings" meeting JOIN "Enrollments" enrollment ON enrollment."courseId" = meeting."courseId"
    WHERE meeting.id = :meetingId AND enrollment.id = :enrollmentId
    ON CONFLICT ("meetingId", "enrollmentId") DO UPDATE SET attendance = EXCLUDED.attendance, grade = EXCLUDED.grade
    RETURNING attendance, grade
  `, { replacements: { meetingId, enrollmentId, attendance, grade } });
  if (!rows.length) return res.status(404).json({ error: 'Этот студент не записан на курс' });
  return res.json({ data: rows[0] });
});

module.exports = router;
