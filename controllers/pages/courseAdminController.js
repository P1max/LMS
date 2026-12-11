'use strict';

const jwt = require('jsonwebtoken');
const courseModel = require('../../db/models/courseModel');
const formConstraints = require('../../config/courseConstraints.json');
const validateForm = require('../../utils/courseForm');
const { parseId } = require('../../utils/validation');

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

function pickFields(course) {
  return Object.fromEntries(Object.keys(fields).map((field) => [field, course[field]]));
}

const editTokenOptions = { algorithms: ['HS256'], audience: 'course-edit' };

function signEditState(req, courseId, kind, state) {
  return jwt.sign({ courseId, editorId: req.user.id, kind, state }, process.env.JWT_SECRET, {
    algorithm: 'HS256', audience: editTokenOptions.audience, expiresIn: '1h',
  });
}

function readEditState(req, id, kind) {
  try {
    const token = jwt.verify(req.body?.editState, process.env.JWT_SECRET, editTokenOptions);
    if (token.courseId === id && token.editorId === req.user.id && token.kind === kind) return token.state;
  } catch (_error) {
    return null;
  }
  return null;
}

function renderEditor(req, res, course, { form = course, editState, status = 200, error = null } = {}) {
  return res.status(status).render('course-edit', {
    user: req.user, title: 'Редактирование курса', course, form, formConstraints, error,
    editState: editState ?? signEditState(req, course.id, 'edit', {
      revision: courseModel.revisionOf(course), baseline: pickFields(course),
    }),
  });
}

function renderConflict(req, res, course, baseline, draft) {
  const current = pickFields(course);
  const merged = { ...current };
  const changes = [];
  const choices = {};

  for (const [field, name] of Object.entries(fields)) {
    const changedInDatabase = current[field] !== baseline[field];
    const changedByEditor = draft[field] !== baseline[field];
    if (!changedInDatabase && !changedByEditor) continue;

    const conflict = changedInDatabase && changedByEditor && current[field] !== draft[field];
    if (conflict) {
      choices[field] = draft[field];
    } else if (changedByEditor) {
      merged[field] = draft[field];
    }

    changes.push({
      field, name, before: baseline[field], current: current[field], draft: draft[field],
      changedInDatabase, changedByEditor, conflict,
    });
  }

  return res.status(409).render('course-edit-conflict', {
    title: 'Сравнение правок', user: req.user, course, changes,
    hasConflicts: Object.keys(choices).length > 0,
    editState: signEditState(req, course.id, 'resolve', {
      revision: courseModel.revisionOf(course), baseline: current, merged, choices,
    }),
  });
}

async function saveCandidate(req, res, id, state, data) {
  const result = await courseModel.changeIfCurrent(id, state.revision, data);
  if (result.status === 'missing') {
    return missingCourse(res, 'Курс удалён другим пользователем. Изменения не сохранены.');
  }
  if (result.status === 'conflict') {
    return renderConflict(req, res, result.course, state.baseline, data);
  }
  return res.redirect(303, '/item/' + id);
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
  const state = readEditState(req, id, 'edit');
  if (!state) return invalidRevision(res);

  const { error, data, form } = validateForm(req.body);
  if (error) {
    const course = await courseModel.getById(id);
    return course
      ? renderEditor(req, res, course, { form, editState: req.body.editState, status: 400, error })
      : missingCourse(res);
  }

  return saveCandidate(req, res, id, state, data);
}

async function resolveEdit(req, res) {
  const id = readId(req);
  if (!id) return missingCourse(res);
  const state = readEditState(req, id, 'resolve');
  if (!state) return invalidRevision(res);

  const data = { ...state.merged };
  for (const [field, draft] of Object.entries(state.choices)) {
    const choice = req.body[field];
    if (choice === 'draft') data[field] = draft;
    else if (choice !== 'current') {
      return renderError(res, 400, 'Выберите вариант', 'Укажите, какие значения сохранить.');
    }
  }
  return saveCandidate(req, res, id, state, data);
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

module.exports = { renderEdit, saveEdit, resolveEdit, renderDelete, deleteCourse };
