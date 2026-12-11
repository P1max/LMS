'use strict';

const lessonModel = require('../../db/models/lessonModel');
const { parseId } = require('../../utils/validation');

async function getLessons(req, res) {
  const { courseId, search } = req.query;
  let parsedCourseId;

  if (courseId !== undefined) {
    parsedCourseId = parseId(courseId);
    if (!parsedCourseId) {
      return res.status(400).json({ error: 'courseId must be a positive integer' });
    }
  }
  if (search !== undefined && typeof search !== 'string') {
    return res.status(400).json({ error: 'Search must be a string' });
  }
  if (typeof search === 'string' && search.length > 100) {
    return res.status(400).json({ error: 'Search must not exceed 100 characters' });
  }

  const lessons = await lessonModel.getAll({ courseId: parsedCourseId, search: search?.trim() });
  return res.status(200).json({ count: lessons.length, data: lessons });
}

async function getLessonById(_req, res) {
  const id = res.locals.resourceId;

  const lesson = await lessonModel.getById(id);
  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found' });
  }

  return res.status(200).json({ data: lesson });
}

async function createLesson(req, res) {
  const lesson = await lessonModel.create(req.body);
  return res.status(201).location(`/api/v1/lessons/${lesson.id}`).json({ data: lesson });
}

async function updateLesson(req, res) {
  const id = res.locals.resourceId;

  const lesson = await lessonModel.update(id, req.body);
  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found' });
  }

  return res.status(200).json({ data: lesson });
}

async function patchLesson(req, res) {
  const id = res.locals.resourceId;

  const lesson = await lessonModel.update(id, req.body);
  if (!lesson) {
    return res.status(404).json({ error: 'Lesson not found' });
  }

  return res.status(200).json({ data: lesson });
}

async function deleteLesson(_req, res) {
  const id = res.locals.resourceId;

  if (!await lessonModel.remove(id)) {
    return res.status(404).json({ error: 'Lesson not found' });
  }

  return res.status(204).send();
}

module.exports = {
  getLessons,
  getLessonById,
  createLesson,
  updateLesson,
  patchLesson,
  deleteLesson,
};
