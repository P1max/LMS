const { Course } = require('../../../db/postgres/models');

const courseFields = ['id', 'title', 'description', 'teacher', 'durationHours'];

function publishedCourses() {
  return Course.findAll({
    where: { status: 'published' }, attributes: courseFields, order: [['title', 'ASC'], ['id', 'ASC']],
  });
}

module.exports = { courseFields, publishedCourses };
