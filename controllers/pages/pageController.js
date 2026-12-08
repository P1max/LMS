'use strict';

const courseModel = require('../../db/models/courseModel');
const COURSE_CONSTRAINTS = require('../../config/courseConstraints.json');
const validateSearchQuery = require('../../utils/searchQuery');
const validateStatusQuery = require('../../utils/validateStatusQuery');
const validateForm = require('../../utils/courseForm');

function formatDate(value) {
  return new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

function renderErrorPage(res, status, message) {
  return res.status(status).render('error', {
    statusCode: status,
    title: status === 404 ? 'Курс не найден' : 'Некорректный запрос',
    message,
    actionLabel: 'К списку курсов',
  });
}

function getPageData(req) {
  return {
    user: req.user,
    formatDate,
    formConstraints: COURSE_CONSTRAINTS,
  };
}

async function renderHome(req, res) {
  const { error, search } = validateSearchQuery(
    req.query.search,
    COURSE_CONSTRAINTS.search.maxLength,
  );
  const { error: statusError, status } = validateStatusQuery(
    req.query.status,
    COURSE_CONSTRAINTS.allowedStatuses,
  );

  if (error || statusError) {
    return res.status(400).render('index', {
      ...getPageData(req),
      title: 'Курсы',
      courses: [],
      error: error || statusError,
      filters: {
        search: '',
        status,
      },
    });
  }

  const courses = await courseModel.getAll({
    status,
    search,
  });

  return res.status(200).render('index', {
    ...getPageData(req),
    title: 'Курсы',
    courses,
    error: null,
    filters: {
      search,
      status,
    },
  });
}

function parseCourseId(rawId) {
  if (typeof rawId !== 'string' || rawId.length > 16 || !/^\d+$/.test(rawId)) {
    return null;
  }

  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function renderCourse(req, res) {
  const id = parseCourseId(req.params.id);
  if (!id) {
    return renderErrorPage(res, 400, 'Не удалось открыть курс по этой ссылке. Выберите курс в каталоге.');
  }

  const course = await courseModel.getById(id);

  if (!course) {
    return renderErrorPage(res, 404, 'Этот курс больше недоступен. Выберите другой курс в каталоге.');
  }

  return res.render('item', {
    ...getPageData(req),
    title: course.title,
    course,
  });
}

function renderAddForm(req, res) {
  return res.render('add', {
    ...getPageData(req),
    title: 'Добавление курса',
    form: {},
    error: null,
  });
}

async function addCourse(req, res) {
  const result = validateForm(req.body);

  if (result.error) {
    return res.status(400).render('add', {
      ...getPageData(req),
      title: 'Добавление курса',
      form: result.form,
      error: result.error,
    });
  }

  await courseModel.create(result.data);
  return res.redirect(303, '/');
}

module.exports = {
  renderHome,
  renderCourse,
  renderAddForm,
  addCourse,
  formatDate,
};
