'use strict';

const express = require('express');
const { authenticate, isAdmin } = require('../../middleware/auth');
const {
  getCourses,
  getCourseById,
  createCourse,
  updateCourse,
  deleteCourse,
  addLesson,
  updateLesson,
} = require('../controllers/courseController');
const { ensureMongoConnection } = require('../middleware');

const router = express.Router();

router.use(ensureMongoConnection);
router.get('/', getCourses);
router.get('/:id', getCourseById);
router.post('/', authenticate, isAdmin, createCourse);
router.post('/:id/lessons', authenticate, isAdmin, addLesson);
router.patch('/:id/lessons/:lessonId', authenticate, isAdmin, updateLesson);
router.put('/:id', authenticate, isAdmin, updateCourse);
router.delete('/:id', authenticate, isAdmin, deleteCourse);

module.exports = router;
