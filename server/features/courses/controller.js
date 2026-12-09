const { Op, ForeignKeyConstraintError } = require('sequelize');
const { Course, sequelize } = require('../../../db/postgres/models');
const { statuses, searchLength } = require('./constraints.json');

async function getCourses(req, res) {
  const { status, search } = req.query;
  if (status !== undefined && !statuses.includes(status)) {
    return res.status(400).json({ error: 'Выберите допустимый статус курса' });
  }
  if (search !== undefined && (typeof search !== 'string' || search.length > searchLength)) {
    return res.status(400).json({ error: `Поисковая строка должна содержать не более ${searchLength} символов` });
  }

  const where = {};
  if (status) where.status = status;
  if (search?.trim()) {
    const pattern = '%' + search.trim().replace(/[\\%_]/g, '\\$&') + '%';
    where[Op.or] = ['title', 'description', 'teacher'].map((field) => ({ [field]: { [Op.iLike]: pattern } }));
  }

  const courses = await Course.findAll({ where, order: [['id', 'ASC']] });
  return res.json({ count: courses.length, data: courses });
}

const revisionTag = (course) => `"${course.version}"`;
const notFound = (res) => res.status(404).json({ error: 'Course not found' });

async function getCourseById(_req, res) {
  const course = await Course.findByPk(res.locals.courseId);
  if (!course) return notFound(res);
  return res.set('ETag', revisionTag(course)).json({ data: course });
}

async function createCourse(_req, res) {
  const course = await Course.create(res.locals.courseData);
  return res.status(201).location(`/courses/${course.id}`).set('ETag', revisionTag(course)).json({ data: course });
}

async function withCourseVersion(req, res, write) {
  const expected = req.get('If-Match');
  if (!expected) return res.status(428).json({ error: 'Передайте версию курса из ETag в заголовке If-Match' });
  if (!/^"(0|[1-9]\d{0,9})"$/.test(expected)) return res.status(400).json({ error: 'Некорректная версия курса' });

  const id = res.locals.courseId;
  const outcome = await sequelize.transaction(async (transaction) => {
    const course = await Course.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!course) return { status: 'missing' };
    if (expected !== revisionTag(course)) return { status: 'changed', course };
    return write(course, transaction);
  });

  if (outcome.status === 'missing') return notFound(res);
  if (outcome.status === 'changed') {
    return res.status(409).set('ETag', revisionTag(outcome.course)).json({
      code: 'COURSE_VERSION_CONFLICT', error: 'Курс изменился. Проверьте актуальные данные.', data: outcome.course,
    });
  }
  if (outcome.status === 'inUse') {
    return res.status(409).json({ error: 'У курса есть учебная история. Архивируйте курс, чтобы сохранить данные.' });
  }
  if (outcome.status === 'deleted') return res.status(204).end();
  return res.set('ETag', revisionTag(outcome.course)).json({ data: outcome.course });
}

function updateCourse(req, res) {
  return withCourseVersion(req, res, async (course, transaction) => {
    await course.update(res.locals.courseData, { transaction });
    return { status: 'updated', course };
  });
}

async function deleteCourse(req, res) {
  try {
    return await withCourseVersion(req, res, async (course, transaction) => {
      const [[{ inUse }]] = await sequelize.query(`
        SELECT EXISTS (SELECT 1 FROM "ClassMeetings" WHERE "courseId" = :id)
          OR EXISTS (SELECT 1 FROM "TeachingAssignments" WHERE "courseId" = :id)
          OR EXISTS (SELECT 1 FROM "Lessons" WHERE "courseId" = :id)
          OR EXISTS (SELECT 1 FROM "Enrollments" WHERE "courseId" = :id) AS "inUse"
      `, { replacements: { id: course.id }, transaction });
      if (inUse) return { status: 'inUse' };
      await course.destroy({ transaction });
      return { status: 'deleted' };
    });
  } catch (error) {
    if (error instanceof ForeignKeyConstraintError) {
      return res.status(409).json({ error: 'У курса есть учебная история. Архивируйте курс, чтобы сохранить данные.' });
    }
    throw error;
  }
}

module.exports = { getCourses, getCourseById, createCourse, updateCourse, deleteCourse };
