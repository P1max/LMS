'use strict';

const { Course } = require('./index');
const { createRepository, trimFields } = require('./recordRepositoryModel');

module.exports = createRepository(Course, ['title', 'description', 'teacher'], trimFields);
