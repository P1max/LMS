'use strict';

const { courseSchema, studentSchema, lessonSchema } = require('./apiSchemas');

module.exports = [
  {
    path: '/courses',
    tag: 'Курсы',
    schema: courseSchema,
    filters: { status: 'Статус курса' },
    example: {
      title: 'Курс для защиты',
      description: 'Основы веб-разработки',
      teacher: 'Елена Волкова',
      durationHours: 40,
      status: 'draft',
      startDate: '2026-12-14T09:00:00.000Z',
    },
    patch: { status: 'published' },
    deleteConflict: 'У курса есть занятия',
  },
  {
    path: '/students',
    tag: 'Студенты',
    schema: studentSchema,
    filters: { group: 'Учебная группа' },
    example: { fullName: 'Иван Петров', email: 'demo.student@lms.local', group: 'ИТ-21' },
    patch: { group: 'ИТ-22' },
    writeConflict: 'Адрес электронной почты уже занят',
  },
  {
    path: '/lessons',
    tag: 'Занятия',
    schema: lessonSchema,
    filters: { courseId: 'Идентификатор курса' },
    example: {
      courseId: 1,
      title: 'Основы CSS',
      description: 'Селекторы, свойства и каскад',
      orderNumber: 2,
      durationMinutes: 90,
    },
    patch: { durationMinutes: 110 },
  },
];
