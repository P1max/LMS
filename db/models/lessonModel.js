'use strict';

const { Lesson } = require('./index');
const { createRepository } = require('./recordRepositoryModel');

module.exports = createRepository(Lesson, ['title', 'description']);
