'use strict';

const courseModel = require('../models/courseModel');
const formConstraints = require('../config/courseConstraints.json');
const validateForm = require('../utils/courseForm');
const { parseId } = require('../utils/validation');

const fields = {
  title: 'Название курса',
  description: 'Описание',
  teacher: 'Преподаватель',
  durationHours: 'Продолжительность, часов',
  status: 'Статус',
};

function renderError(res, status, title, message) {
  return res.status(status).render('error', { statusCode: status, title, message });
}

function readId(req) {
  const id = parseId(req.params.id);
  return id <= 2147483647 ? id : null;
}

function readRevision(req) {
  const revision = req.body?.revision;
  return typeof revision === 'string' && /^[a-f0-9]{64}$/.test(revision) ? revision : null;
}

function missingCourse(res, message = 'Курс уже удалён или не существует.') {
  return renderError(res, 404, 'Курс не найден', message);
}

function invalidRevision(res) {
  return renderError(res, 400, 'Откройте форму заново', 'Версия курса отсутствует или указана неверно.');
}

function renderEditor(req, res, course, { form = course, revision = courseModel.revisionOf(course), status = 200, error = null, differences = null } = {}) {
  return res.status(status).render('course-edit', {
    user: req.user, title: 'Редактирование курса', course, form, revision, formConstraints, error, differences,
  });
}

function renderDeleteConfirmation(req, res, course, { status = 200, error = null } = {}) {
  return res.status(status).render('course-delete', {
    user: req.user, title: 'Удаление курса', course, revision: courseModel.revisionOf(course), error,
  });
}

async function renderEdit(req, res) {
  const id = readId(req);
  const course = id && await courseModel.getById(id);
  return course ? renderEditor(req, res, course) : missingCourse(res);
}

async function saveEdit(req, res) {
  const id = readId(req);
  if (!id) return missingCourse(res);
  const revision = readRevision(req);
  if (!revision) return invalidRevision(res);

  const { error, data, form } = validateForm(req.body);
  if (error) {
    const course = await courseModel.getById(id);
    return course
      ? renderEditor(req, res, course, { form, revision, status: 400, error })
      : missingCourse(res);
  }

  const result = await courseModel.changeIfCurrent(id, revision, data);
  if (result.status === 'missing') {
    return missingCourse(res, 'Курс удалён другим пользователем. Изменения не сохранены.');
  }
  if (result.status === 'conflict') {
    const course = result.course;
    const differences = Object.entries(fields)
      .filter(([field]) => course[field] !== data[field])
      .map(([field, name]) => ({ name, current: course[field], draft: data[field] }));
    return renderEditor(req, res, course, { form, status: 409, differences });
  }
  return res.redirect(303, '/item/' + id);
}

async function renderDelete(req, res) {
  const id = readId(req);
  const course = id && await courseModel.getById(id);
  return course ? renderDeleteConfirmation(req, res, course) : missingCourse(res);
}

async function deleteCourse(req, res) {
  const id = readId(req);
  if (!id) return missingCourse(res);
  const revision = readRevision(req);
  if (!revision) return invalidRevision(res);

  try {
    const result = await courseModel.changeIfCurrent(id, revision);
    if (result.status === 'missing') return missingCourse(res);
    if (result.status === 'conflict') {
      return renderDeleteConfirmation(req, res, result.course, {
        status: 409,
        error: 'Курс изменился. Проверьте актуальные данные и подтвердите удаление заново.',
      });
    }
    return res.redirect(303, '/');
  } catch (error) {
    if (error.parent?.constraint !== 'Lessons_courseId_fkey') throw error;
    const course = await courseModel.getById(id);
    if (!course) return missingCourse(res);
    return renderDeleteConfirmation(req, res, course, {
      status: 409,
      error: 'У курса есть занятия. Сначала удалите связанные занятия.',
    });
  }
}

module.exports = { renderEdit, saveEdit, renderDelete, deleteCourse };
