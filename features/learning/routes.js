const express = require('express');
const { Course, Lesson, Enrollment, LessonCompletion, sequelize } = require('../../models');
const { authenticate, isAdmin } = require('../../middleware/auth');
const { isMongoConnected } = require('../../mongo/db');
const LessonMaterial = require('../../mongo/models/lessonMaterial');
const GroupMaterial = require('../../mongo/models/groupMaterial');
const { publishedLessons } = require('../materials/reader');

const router = express.Router();
const lessonFields = ['id', 'position', 'title'];
const courseFields = ['id', 'title', 'description', 'teacher', 'durationHours'];
const parseId = (value) => /^\d{1,10}$/.test(value) && Number(value) > 0 && Number(value) <= 2147483647;

router.param('courseId', async (req, res, next, id) => {
  if (!parseId(id)) return res.status(400).json({ error: 'Некорректный номер курса' });
  req.course = await Course.findOne({ where: { id, status: 'published' }, attributes: courseFields });
  if (!req.course) return res.status(404).json({ error: 'Курс не найден' });
  return next();
});

router.get('/courses', async (_req, res) => {
  const courses = await Course.findAll({
    where: { status: 'published' }, attributes: courseFields, order: [['title', 'ASC']],
  });
  res.json({ data: courses });
});

router.get('/courses/:courseId', async (req, res) => {
  const lessons = await Lesson.findAll({
    where: { courseId: req.course.id, groupId: null }, attributes: lessonFields, order: [['position', 'ASC']],
  });
  res.json({ data: { course: req.course, lessons } });
});

async function privateProgram(courseId, groupId) {
  if (!groupId) return [];
  const scoped = await Lesson.findAll({ where: { courseId, groupId }, order: [['position', 'ASC']], raw: true });
  return publishedLessons(scoped);
}

router.get('/courses/:courseId/program', authenticate, async (req, res) => {
  const groupId = req.user.role === 'student' ? req.user.groupId : null;
  const data = await privateProgram(req.course.id, groupId);
  res.json({ data });
});

router.get('/courses/:courseId/progress', authenticate, async (req, res) => {
  const enrollment = await Enrollment.findOne({ where: { courseId: req.course.id, userId: req.user.id } });
  const completions = enrollment ? await LessonCompletion.findAll({
    where: { enrollmentId: enrollment.id }, attributes: ['lessonId'],
  }) : [];
  res.json({ data: { enrolled: Boolean(enrollment), completedIds: completions.map(({ lessonId }) => lessonId) } });
});

router.put('/courses/:courseId/enrollment', authenticate, async (req, res) => {
  if (req.user.role !== 'student') return res.status(403).json({ error: 'Запись доступна студентам' });
  const commonLessons = await Lesson.count({ where: { courseId: req.course.id, groupId: null } });
  if (!commonLessons && !(await privateProgram(req.course.id, req.user.groupId)).length) {
    return res.status(409).json({ error: 'Программа курса ещё готовится' });
  }
  const [, created] = await Enrollment.findOrCreate({ where: { courseId: req.course.id, userId: req.user.id } });
  if (created) req.app.locals.notifyProgress(req.course.id);
  return res.status(created ? 201 : 200).json({ data: { enrolled: true } });
});

async function requireEnrollment(req, res, next) {
  req.enrollment = await Enrollment.findOne({ where: { courseId: req.course.id, userId: req.user.id } });
  if (!req.enrollment) return res.status(403).json({ error: 'Сначала запишитесь на курс' });
  return next();
}

async function loadLesson(req, res, next) {
  if (!parseId(req.params.lessonId)) return res.status(400).json({ error: 'Некорректный номер занятия' });
  req.lesson = await Lesson.findOne({ where: { id: req.params.lessonId, courseId: req.course.id } });
  if (!req.lesson || (req.lesson.groupId !== null &&
      (req.user.role !== 'student' || req.user.groupId !== req.lesson.groupId))) {
    return res.status(404).json({ error: 'Занятие не найдено' });
  }
  return next();
}

router.get('/courses/:courseId/lessons/:lessonId', authenticate, requireEnrollment, loadLesson, async (req, res) => {
  if (!isMongoConnected()) return res.status(503).json({ error: 'Материалы временно недоступны' });
  const material = req.lesson.groupId === null
    ? await LessonMaterial.findById(req.lesson.materialKey).select('blocks').lean()
    : (await GroupMaterial.findById(req.lesson.materialKey).select('published').lean())?.published;
  if (!material) return res.status(404).json({ error: 'Материал занятия ещё не опубликован' });
  return res.json({ data: { blocks: material.blocks } });
});

router.put('/courses/:courseId/lessons/:lessonId/completion', authenticate, requireEnrollment, loadLesson, async (req, res) => {
  // A completion counts only for a lesson that actually has published content.
  if (!isMongoConnected()) return res.status(503).json({ error: 'Материалы временно недоступны' });
  const materialExists = req.lesson.groupId === null
    ? await LessonMaterial.exists({ _id: req.lesson.materialKey })
    : await GroupMaterial.exists({ _id: req.lesson.materialKey, publishedAt: { $ne: null } });
  if (!materialExists) {
    return res.status(404).json({ error: 'Материал занятия ещё не опубликован' });
  }
  const [, created] = await LessonCompletion.findOrCreate({ where: { enrollmentId: req.enrollment.id, lessonId: req.lesson.id } });
  if (created) req.app.locals.notifyProgress(req.course.id);
  return res.json({ data: { completed: true } });
});

router.get('/courses/:courseId/insights', authenticate, isAdmin, async (req, res) => {
  const [rows] = await sequelize.query(`
    SELECT lesson.id, lesson.title, lesson.position,
      COUNT(completion.id)::integer AS completed,
      (SELECT COUNT(*)::integer FROM "Enrollments" WHERE "courseId" = :courseId) AS enrolled
    FROM "Lessons" lesson
    LEFT JOIN "LessonCompletions" completion ON completion."lessonId" = lesson.id
    WHERE lesson."courseId" = :courseId AND lesson."groupId" IS NULL
    GROUP BY lesson.id
    ORDER BY lesson.position
  `, { replacements: { courseId: req.course.id } });
  return res.json({ data: rows });
});

module.exports = router;
