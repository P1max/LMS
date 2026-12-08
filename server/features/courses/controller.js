const { Op } = require('sequelize');
const { Course, sequelize } = require('../../../db/postgres/models');

const ALLOWED_STATUSES = ['draft', 'published', 'archived'];
const REQUIRED_FIELDS = ['title', 'description', 'teacher', 'durationHours'];
const TEXT_LIMITS = { title: 255, description: 2000, teacher: 255 };

function parseId(rawId) {
  const id = Number(rawId);
  return Number.isInteger(id) && id > 0 && id <= 2147483647 ? id : null;
}

function validateCourse(body, { requireAllFields }) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'Request body must be a JSON object';
  }

  if (requireAllFields) {
    const missingField = REQUIRED_FIELDS.find(
      (field) => body[field] === undefined || body[field] === null,
    );

    if (missingField) {
      return `Field "${missingField}" is required`;
    }
  }

  for (const [field, limit] of Object.entries(TEXT_LIMITS)) {
    if (
      body[field] !== undefined &&
      (typeof body[field] !== 'string' || body[field].trim() === '' || body[field].trim().length > limit)
    ) {
      return `Поле «${field}» должно содержать от 1 до ${limit} символов`;
    }
  }

  if (
    body.durationHours !== undefined &&
    (!Number.isInteger(body.durationHours) || body.durationHours < 1 || body.durationHours > 10000)
  ) {
    return 'Количество часов должно быть целым числом от 1 до 10 000';
  }

  if (body.status !== undefined && !ALLOWED_STATUSES.includes(body.status)) {
    return `Field "status" must be one of: ${ALLOWED_STATUSES.join(', ')}`;
  }

  if (
    body.startDate !== undefined &&
    body.startDate !== null &&
    Number.isNaN(Date.parse(body.startDate))
  ) {
    return 'Field "startDate" must contain a valid date';
  }

  return null;
}

function getCourseData(body) {
  const data = {
    title: body.title.trim(),
    description: body.description.trim(),
    teacher: body.teacher.trim(),
    durationHours: body.durationHours,
    status: body.status || 'draft',
  };

  if (body.startDate !== undefined) {
    data.startDate = body.startDate === null ? null : new Date(body.startDate);
  }

  return data;
}

async function getCourses(req, res, next) {
  try {
    const where = {};

    if (req.query.status !== undefined && !ALLOWED_STATUSES.includes(req.query.status)) {
      return res.status(400).json({ error: 'Выберите допустимый статус курса' });
    }
    if (req.query.search !== undefined && (typeof req.query.search !== 'string' || req.query.search.length > 120)) {
      return res.status(400).json({ error: 'Поисковая строка должна содержать не более 120 символов' });
    }
    if (req.query.status) {
      where.status = req.query.status;
    }

    if (req.query.search) {
      const search = '%' + req.query.search.replace(/[\\%_]/g, '\\$&') + '%';
      where[Op.or] = [
        { title: { [Op.iLike]: search } },
        { description: { [Op.iLike]: search } },
        { teacher: { [Op.iLike]: search } },
      ];
    }

    const courses = await Course.findAll({
      where,
      order: [['id', 'ASC']],
    });

    return res.status(200).json({ count: courses.length, data: courses });
  } catch (error) {
    return next(error);
  }
}

async function getCourseById(req, res, next) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Course ID must be a positive integer' });
  }

  try {
    const course = await Course.findByPk(id);
    if (!course) {
      return res.status(404).json({ error: 'Course not found' });
    }

    return res.status(200).json({ data: course });
  } catch (error) {
    return next(error);
  }
}

async function createCourse(req, res, next) {
  const validationError = validateCourse(req.body, { requireAllFields: true });
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const course = await Course.create(getCourseData(req.body));
    return res.status(201).location(`/courses/${course.id}`).json({ data: course });
  } catch (error) {
    return next(error);
  }
}

async function updateCourse(req, res, next) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Course ID must be a positive integer' });
  }

  const validationError = validateCourse(req.body, { requireAllFields: true });
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const [updatedCount, updatedCourses] = await Course.update(getCourseData(req.body), {
      where: { id },
      returning: true,
    });

    if (updatedCount === 0) {
      return res.status(404).json({ error: 'Course not found' });
    }

    return res.status(200).json({ data: updatedCourses[0] });
  } catch (error) {
    return next(error);
  }
}

async function deleteCourse(req, res, next) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Course ID must be a positive integer' });
  }

  try {
    const outcome = await sequelize.transaction(async (transaction) => {
      const course = await Course.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!course) return 'missing';

      const [[{ inUse }]] = await sequelize.query(`
        SELECT EXISTS (SELECT 1 FROM "ClassMeetings" WHERE "courseId" = :id)
          OR EXISTS (SELECT 1 FROM "TeachingAssignments" WHERE "courseId" = :id)
          OR EXISTS (SELECT 1 FROM "Lessons" WHERE "courseId" = :id)
          OR EXISTS (SELECT 1 FROM "Enrollments" WHERE "courseId" = :id) AS "inUse"
      `, { replacements: { id }, transaction });
      if (inUse) return 'inUse';

      await course.destroy({ transaction });
      return 'deleted';
    });
    if (outcome === 'missing') return res.status(404).json({ error: 'Course not found' });
    if (outcome === 'inUse') {
      return res.status(409).json({ error: 'У курса есть занятия, назначения или записи студентов. Архивируйте курс, чтобы сохранить данные.' });
    }
    return res.status(204).send();
  } catch (error) {
    if (error.name === 'SequelizeForeignKeyConstraintError' && error.parent?.constraint === 'ClassMeetings_courseId_fkey') {
      return res.status(409).json({ error: 'У курса есть занятия в расписании. Архивируйте курс, чтобы сохранить журнал.' });
    }
    return next(error);
  }
}

module.exports = {
  getCourses,
  getCourseById,
  createCourse,
  updateCourse,
  deleteCourse,
};
