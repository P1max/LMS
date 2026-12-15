'use strict';

const express = require('express');
const { courseSchema, studentSchema, lessonSchema } = require('../config/apiSchemas');
const { authenticate, isAdmin } = require('../middleware/auth');
const { validateResourceId, validateBody } = require('../middleware/apiValidation');
const courseController = require('../controllers/api/apiCourseController');
const studentController = require('../controllers/api/studentController');
const lessonController = require('../controllers/api/lessonController');

const router = express.Router();
const courseId = validateResourceId('Course');
const studentId = validateResourceId('Student');
const lessonId = validateResourceId('Lesson');
const requireAll = { requireAll: true };

router.get('/', (_req, res) => {
  res.status(200).json({
    name: 'LMS API',
    resources: ['/api/v1/courses', '/api/v1/students', '/api/v1/lessons'],
    documentation: 'API.md in the project root',
  });
});

router.get('/courses', courseController.getCourses);
router.get('/courses/:id', courseId, courseController.getCourseById);
router.post('/courses', authenticate, validateBody(courseSchema, requireAll), courseController.createCourse);
router.put(
  '/courses/:id',
  authenticate,
  isAdmin,
  courseId,
  validateBody(courseSchema, requireAll),
  courseController.updateCourse,
);
router.patch('/courses/:id', authenticate, isAdmin, courseId, validateBody(courseSchema), courseController.patchCourse);
router.delete('/courses/:id', authenticate, isAdmin, courseId, courseController.deleteCourse);

router.get('/students', studentController.getStudents);
router.get('/students/:id', studentId, studentController.getStudentById);
router.post('/students', authenticate, validateBody(studentSchema, requireAll), studentController.createStudent);
router.put(
  '/students/:id',
  authenticate,
  studentId,
  validateBody(studentSchema, requireAll),
  studentController.updateStudent,
);
router.patch('/students/:id', authenticate, studentId, validateBody(studentSchema), studentController.patchStudent);
router.delete('/students/:id', authenticate, studentId, studentController.deleteStudent);

router.get('/lessons', lessonController.getLessons);
router.get('/lessons/:id', lessonId, lessonController.getLessonById);
router.post('/lessons', authenticate, validateBody(lessonSchema, requireAll), lessonController.createLesson);
router.put(
  '/lessons/:id',
  authenticate,
  lessonId,
  validateBody(lessonSchema, requireAll),
  lessonController.updateLesson,
);
router.patch('/lessons/:id', authenticate, lessonId, validateBody(lessonSchema), lessonController.patchLesson);
router.delete('/lessons/:id', authenticate, lessonId, lessonController.deleteLesson);

module.exports = router;
