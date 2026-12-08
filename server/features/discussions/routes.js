const express = require('express');
const { authenticate } = require('../../http/middleware/auth');
const { fail, rows } = require('../academic/store');
const { isMongoConnected } = require('../../../db/mongo/db');
const DiscussionMessage = require('../../../db/mongo/models/discussionMessage');
const { discussionRooms, requireDiscussion, publicMessage, discussionLessons } = require('./store');

const router = express.Router();
const PAGE_SIZE = 40;

router.use(authenticate);
router.get('/rooms', async (req, res) => {
  res.json({ data: await discussionRooms(req.user.id) });
});

const roomPath = '/groups/:groupId/courses/:courseId';

router.get(`${roomPath}/lessons`, async (req, res) => {
  const room = await requireDiscussion(req.user.id, req.params.groupId, req.params.courseId);
  return res.json({ data: await discussionLessons(room) });
});

router.get(`${roomPath}/insights`, async (req, res) => {
  const room = await requireDiscussion(req.user.id, req.params.groupId, req.params.courseId);
  if (!['admin', 'teacher'].includes(req.user.role)) fail(403, 'Аналитика группы доступна преподавателю и администратору');
  if (!isMongoConnected()) fail(503, 'Аналитика обсуждения временно недоступна');
  const lessons = await discussionLessons(room);
  if (!lessons.length) return res.json({ data: [] });

  const { groupId, courseId } = room;
  const enrolled = await rows(`
    SELECT enrollment.id, enrollment."userId" FROM "Enrollments" enrollment
    JOIN "Users" student ON student.id = enrollment."userId"
    WHERE enrollment."courseId" = :courseId AND student."groupId" = :groupId AND student.role = 'student'
  `, { groupId, courseId });
  const lessonIds = lessons.map(({ id }) => id);
  const [progress, questions] = await Promise.all([
    enrolled.length ? rows(`
      SELECT "lessonId", count(*)::integer AS completed FROM "LessonCompletions"
      WHERE "lessonId" IN (:lessonIds) AND "enrollmentId" IN (:enrollmentIds)
      GROUP BY "lessonId"
    `, { lessonIds, enrollmentIds: enrolled.map(({ id }) => id) }) : [],
    DiscussionMessage.aggregate([
      { $match: { groupId, courseId, lessonId: { $in: lessonIds } } },
      { $group: { _id: '$lessonId', count: { $sum: 1 }, authors: { $addToSet: '$authorId' } } },
      { $project: { count: 1, askers: { $size: '$authors' } } },
    ]).option({ maxTimeMS: 5000 }),
  ]);
  const byProgress = new Map(progress.map((item) => [item.lessonId, item.completed]));
  const byQuestions = new Map(questions.map((item) => [item._id, item]));
  const data = lessons.map((lesson) => {
    const completed = byProgress.get(lesson.id) ?? 0;
    const { count = 0, askers = 0 } = byQuestions.get(lesson.id) ?? {};
    return {
      ...lesson, enrolled: enrolled.length, completed, questions: count, askers,
      needsReview: enrolled.length >= 3 && completed * 2 < enrolled.length && askers >= 2,
    };
  });
  return res.json({ data });
});

router.get(`${roomPath}/messages`, async (req, res) => {
  const { groupId, courseId } = await requireDiscussion(req.user.id, req.params.groupId, req.params.courseId);
  const before = req.query.before;
  if (before !== undefined && (typeof before !== 'string' || !/^[a-f0-9]{24}$/i.test(before))) {
    fail(400, 'Некорректная страница истории');
  }
  if (!isMongoConnected()) fail(503, 'История обсуждения временно недоступна');
  const where = { groupId, courseId };
  if (before) where._id = { $lt: before };
  const documents = await DiscussionMessage.find(where).sort({ _id: -1 }).limit(PAGE_SIZE + 1).maxTimeMS(5000).lean();
  const messages = documents.slice(0, PAGE_SIZE).reverse().map(publicMessage);
  res.json({ data: { messages, before: documents.length > PAGE_SIZE ? messages[0].id : null } });
});

module.exports = router;
