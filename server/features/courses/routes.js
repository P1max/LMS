const express = require('express');
const { authenticate, isAdmin } = require('../../http/middleware/auth');
const { getCourses, getCourseById, createCourse, updateCourse, deleteCourse } = require('./controller');
const { readCourseId, readCourseBody } = require('./validation');

const router = express.Router();

router.get('/', getCourses);
router.get('/:id', readCourseId, getCourseById);
router.post('/', authenticate, isAdmin, readCourseBody, createCourse);
router.put('/:id', authenticate, isAdmin, readCourseId, readCourseBody, updateCourse);
router.patch('/:id', authenticate, isAdmin, readCourseId, readCourseBody, updateCourse);
router.delete('/:id', authenticate, isAdmin, readCourseId, deleteCourse);

module.exports = router;
