'use strict';

const express = require('express');
const { courseSchema, studentSchema, lessonSchema } = require('../config/apiSchemas');
const { validateResourceId, validateBody } = require('../middleware/apiValidation');
const courseController = require('../controllers/apiCourseController');
const studentController = require('../controllers/studentController');
const lessonController = require('../controllers/lessonController');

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
router.post('/courses', validateBody(courseSchema, requireAll), courseController.createCourse);
router.put(
  '/courses/:id',
  courseId,
  validateBody(courseSchema, requireAll),
  courseController.updateCourse,
);
router.patch('/courses/:id', courseId, validateBody(courseSchema), courseController.patchCourse);
router.delete('/courses/:id', courseId, courseController.deleteCourse);

router.get('/students', studentController.getStudents);
router.get('/students/:id', studentId, studentController.getStudentById);
router.post('/students', validateBody(studentSchema, requireAll), studentController.createStudent);
router.put(
  '/students/:id',
  studentId,
  validateBody(studentSchema, requireAll),
  studentController.updateStudent,
);
router.patch('/students/:id', studentId, validateBody(studentSchema), studentController.patchStudent);
router.delete('/students/:id', studentId, studentController.deleteStudent);

router.get('/lessons', lessonController.getLessons);
router.get('/lessons/:id', lessonId, lessonController.getLessonById);
router.post('/lessons', validateBody(lessonSchema, requireAll), lessonController.createLesson);
router.put(
  '/lessons/:id',
  lessonId,
  validateBody(lessonSchema, requireAll),
  lessonController.updateLesson,
);
router.patch('/lessons/:id', lessonId, validateBody(lessonSchema), lessonController.patchLesson);
router.delete('/lessons/:id', lessonId, lessonController.deleteLesson);

module.exports = router;
