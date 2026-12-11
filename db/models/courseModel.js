'use strict';

const { createHash } = require('node:crypto');
const { Course, sequelize } = require('./index');
const { createRepository, trimFields } = require('./recordRepositoryModel');

function normalizeCourse(data) {
  const fields = trimFields(data);
  if (typeof fields.startDate === 'string') {
    fields.startDate = new Date(fields.startDate);
  }
  return fields;
}

function revisionOf(course) {
  const { id, title, description, teacher, durationHours, status, startDate, createdAt, updatedAt } = course;
  return createHash('sha256')
    .update(JSON.stringify([id, title, description, teacher, durationHours, status, startDate, createdAt, updatedAt]))
    .digest('hex');
}

function changeIfCurrent(id, expectedRevision, changes) {
  return sequelize.transaction(async (transaction) => {
    const course = await Course.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!course) return { status: 'missing' };
    if (revisionOf(course) !== expectedRevision) return { status: 'conflict', course };

    if (changes) {
      await course.update(normalizeCourse(changes), { transaction });
    } else {
      await course.destroy({ transaction });
    }
    return { status: 'saved' };
  });
}

module.exports = {
  ...createRepository(Course, ['title', 'description', 'teacher'], normalizeCourse),
  revisionOf,
  changeIfCurrent,
};
