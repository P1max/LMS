'use strict';

const { Course } = require('./index');
const { createRepository, trimFields } = require('./recordRepositoryModel');

function normalizeCourse(data) {
  const fields = trimFields(data);
  if (typeof fields.startDate === 'string') {
    fields.startDate = new Date(fields.startDate);
  }
  return fields;
}

module.exports = createRepository(Course, ['title', 'description', 'teacher'], normalizeCourse);
