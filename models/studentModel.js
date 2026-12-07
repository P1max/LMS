'use strict';

const { Student } = require('./index');
const { createRepository, trimFields } = require('./recordRepositoryModel');

module.exports = createRepository(Student, ['fullName', 'email'], (data) => {
  const fields = trimFields(data);
  if (fields.email !== undefined) {
    fields.email = fields.email.toLowerCase();
  }
  return fields;
});
