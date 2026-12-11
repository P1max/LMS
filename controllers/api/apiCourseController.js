'use strict';

const courseModel = require('../../db/models/courseModel');
const { courseSchema } = require('../../config/apiSchemas');

async function getCourses(req, res) {
  const { status, search } = req.query;
  if (status !== undefined && !courseSchema.status.values.includes(status)) {
    return res.status(400).json({ error: 'Invalid course status filter' });
  }
  if (search !== undefined && typeof search !== 'string') {
    return res.status(400).json({ error: 'Search must be a string' });
  }
  if (typeof search === 'string' && search.length > 100) {
    return res.status(400).json({ error: 'Search must not exceed 100 characters' });
  }

  const courses = await courseModel.getAll({ status, search });
  return res.status(200).json({ count: courses.length, data: courses });
}

async function getCourseById(_req, res) {
  const id = res.locals.resourceId;

  const course = await courseModel.getById(id);
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }

  return res.status(200).json({ data: course });
}

async function createCourse(req, res) {
  const course = await courseModel.create(req.body);
  return res.status(201).location(`/api/v1/courses/${course.id}`).json({ data: course });
}

async function updateCourse(req, res) {
  const id = res.locals.resourceId;

  const course = await courseModel.update(id, { status: 'draft', ...req.body });
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }

  return res.status(200).json({ data: course });
}

async function patchCourse(req, res) {
  const id = res.locals.resourceId;

  const course = await courseModel.update(id, req.body);
  if (!course) {
    return res.status(404).json({ error: 'Course not found' });
  }

  return res.status(200).json({ data: course });
}

async function deleteCourse(_req, res) {
  const id = res.locals.resourceId;

  try {
    if (!(await courseModel.remove(id))) {
      return res.status(404).json({ error: 'Course not found' });
    }
    return res.status(204).send();
  } catch (error) {
    if (error.parent?.constraint === 'Lessons_courseId_fkey') {
      return res.status(409).json({ error: 'Course has lessons and cannot be deleted' });
    }
    throw error;
  }
}

module.exports = {
  getCourses,
  getCourseById,
  createCourse,
  updateCourse,
  patchCourse,
  deleteCourse,
};
