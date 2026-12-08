const express = require('express');
const { randomUUID } = require('node:crypto');
const { Lesson } = require('../../../db/postgres/models');
const { authenticate } = require('../../http/middleware/auth');
const { validId, fail, rows, academicWrite } = require('../academic/store');
const GroupMaterial = require('../../../db/mongo/models/groupMaterial');
const { requireMaterials } = require('./reader');

const router = express.Router();

router.use(authenticate, (req, _res, next) => {
  if (!['admin', 'teacher'].includes(req.user.role)) fail(403, 'Редактор доступен сотрудникам');
  next();
});

const assignmentQuery = `
  SELECT assignment."groupId", assignment."courseId", academic_group.name AS "groupName", course.title AS "courseTitle",
    course.status
  FROM "TeachingAssignments" assignment
  JOIN "AcademicGroups" academic_group ON academic_group.id = assignment."groupId"
  JOIN "Courses" course ON course.id = assignment."courseId"
  WHERE (:role = 'admin' OR assignment."teacherId" = :actorId)
`;

async function requireAssignment(actor, groupId, courseId, transaction) {
  if (!validId(groupId) || !validId(courseId)) fail(400, 'Проверьте группу и курс');
  if (!['admin', 'teacher'].includes(actor.role)) fail(403, 'Редактор доступен сотрудникам');
  const [assignment] = await rows(`${assignmentQuery}
    AND assignment."groupId" = :groupId AND assignment."courseId" = :courseId`, {
    role: actor.role, actorId: actor.id, groupId, courseId,
  }, transaction);
  if (!assignment) fail(403, 'Курс этой группы вам не назначен');
  return assignment;
}

router.get('/assignments', async (req, res) => {
  const data = await rows(`${assignmentQuery} ORDER BY academic_group.name, course.title`, {
    role: req.user.role, actorId: req.user.id,
  });
  res.json({ data });
});

router.get('/groups/:groupId/courses/:courseId/lessons', async (req, res) => {
  const { groupId, courseId } = req.params;
  const assignment = await requireAssignment(req.user, groupId, courseId);
  const lessons = await Lesson.findAll({ where: { groupId, courseId }, order: [['position', 'ASC']], raw: true });
  requireMaterials();
  const documents = await GroupMaterial.find({ _id: { $in: lessons.map(({ materialKey }) => materialKey) } })
    .select('draft.title publishedAt revision publishedRevision').lean();
  const byKey = new Map(documents.map((document) => [document._id, document]));
  const program = lessons.map(({ id, materialKey }) => {
    const document = byKey.get(materialKey);
    return {
      id, title: document?.draft?.title || 'Новое занятие',
      publishedAt: document?.publishedAt ?? null,
      hasChanges: document?.publishedRevision !== document?.revision || !document,
    };
  });
  res.json({ data: { assignment, lessons: program } });
});

router.post('/groups/:groupId/courses/:courseId/lessons', async (req, res) => {
  const { groupId, courseId } = req.params;
  const data = await academicWrite(req.user.id, async (transaction, actor) => {
    await requireAssignment(actor, groupId, courseId, transaction);
    requireMaterials();
    const position = (await Lesson.max('position', { where: { courseId }, transaction }) || 0) + 1;
    const lesson = await Lesson.create({ groupId, courseId, title: null, position, materialKey: randomUUID() }, { transaction });
    return { id: lesson.id };
  });
  res.status(201).json({ data });
});

async function scopedLesson(actor, params, transaction) {
  const { groupId, courseId, lessonId } = params;
  const assignment = await requireAssignment(actor, groupId, courseId, transaction);
  if (!validId(lessonId)) fail(400, 'Некорректный номер занятия');
  const lesson = await Lesson.findOne({ where: { id: lessonId, groupId, courseId }, transaction });
  if (!lesson) fail(404, 'Занятие не найдено');
  requireMaterials();
  return { lesson, assignment };
}

function editorData(document) {
  return {
    draft: document?.draft || { title: '', blocks: [] },
    revision: document?.revision || 0,
    publishedRevision: document?.publishedRevision ?? null,
    publishedAt: document?.publishedAt ?? null,
  };
}

router.get('/groups/:groupId/courses/:courseId/lessons/:lessonId', async (req, res) => {
  const { lesson } = await scopedLesson(req.user, req.params);
  res.json({ data: editorData(await GroupMaterial.findById(lesson.materialKey).lean()) });
});

function readDraft(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const { blocks, revision } = body ?? {};
  if (!title || title.length > 120 || !Array.isArray(blocks) || blocks.length > 12 ||
      !Number.isSafeInteger(revision) || revision < 0 ||
      blocks.some((block) => !['text', 'code', 'practice'].includes(block?.kind) ||
        typeof block.text !== 'string' || !block.text.trim() || block.text.length > 12000) ||
      blocks.reduce((total, { text }) => total + text.length, 0) > 16000) {
    fail(400, 'Укажите название и до 12 блоков, суммарно до 16 000 символов');
  }
  return { title, blocks: blocks.map(({ kind, text }) => ({ kind, text })), revision };
}

const changed = () => fail(409, 'Материал уже изменился. Откройте свежую версию и повторите правку');

router.put('/groups/:groupId/courses/:courseId/lessons/:lessonId/draft', async (req, res) => {
  const { title, blocks, revision } = readDraft(req.body);
  const data = await academicWrite(req.user.id, async (transaction, actor) => {
    const { lesson } = await scopedLesson(actor, req.params, transaction);
    const draft = { title, blocks };
    if (revision === 0) {
      try {
        return editorData((await GroupMaterial.create({ _id: lesson.materialKey, draft, revision: 1, editedBy: actor.id })).toObject());
      } catch (error) {
        if (error.code === 11000) changed();
        throw error;
      }
    }
    const document = await GroupMaterial.findOneAndUpdate({ _id: lesson.materialKey, revision },
      { $set: { draft, editedBy: actor.id }, $inc: { revision: 1 } }, { returnDocument: 'after', runValidators: true }).lean();
    if (!document) changed();
    return editorData(document);
  });
  res.json({ data });
});

router.put('/groups/:groupId/courses/:courseId/lessons/:lessonId/publication', async (req, res) => {
  const revision = req.body?.revision;
  if (!Number.isSafeInteger(revision) || revision < 1) fail(400, 'Сначала сохраните черновик');
  const data = await academicWrite(req.user.id, async (transaction, actor) => {
    const { lesson, assignment } = await scopedLesson(actor, req.params, transaction);
    if (assignment.status !== 'published') fail(409, 'Сначала опубликуйте курс');
    const current = await GroupMaterial.findById(lesson.materialKey).lean();
    if (current?.revision !== revision) changed();
    if (!current.draft.blocks.length) fail(400, 'Добавьте хотя бы один блок материала');
    if (current.publishedRevision === revision) return editorData(current);
    const document = await GroupMaterial.findOneAndUpdate({ _id: lesson.materialKey, revision },
      { $set: { published: current.draft, publishedRevision: revision, publishedAt: new Date() } },
      { returnDocument: 'after', runValidators: true }).lean();
    if (!document) changed();
    return editorData(document);
  });
  res.json({ data });
});

module.exports = router;
