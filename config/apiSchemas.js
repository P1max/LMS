'use strict';

const courseSchema = {
  title: { type: 'string', required: true, maxLength: 30 },
  description: { type: 'string', required: true, maxLength: 50 },
  teacher: { type: 'string', required: true, maxLength: 25 },
  durationHours: { type: 'positiveNumber', required: true, minimum: 0, maximum: 10000 },
  status: { type: 'string', values: ['draft', 'published', 'archived'] },
  startDate: { type: 'date', nullable: true },
};

const studentSchema = {
  fullName: { type: 'string', required: true, maxLength: 80 },
  email: { type: 'email', required: true, maxLength: 254 },
  group: { type: 'string', required: true, maxLength: 30 },
};

const lessonSchema = {
  courseId: { type: 'positiveInteger', required: true, maximum: 2147483647 },
  title: { type: 'string', required: true, maxLength: 100 },
  description: { type: 'string', required: true, maxLength: 500 },
  orderNumber: { type: 'positiveInteger', required: true, maximum: 10000 },
  durationMinutes: { type: 'positiveInteger', required: true, maximum: 10000 },
};

module.exports = { courseSchema, studentSchema, lessonSchema };
