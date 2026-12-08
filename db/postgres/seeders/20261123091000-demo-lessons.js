const lessons = require('../../../server/features/learning/demo-content');

module.exports = {
  async up(queryInterface) {
    const [courses] = await queryInterface.sequelize.query(
      `SELECT id FROM "Courses" WHERE title = 'Web Development Basics' ORDER BY id LIMIT 1`,
    );
    if (!courses.length) return;

    for (const [position, lesson] of lessons.entries()) {
      await queryInterface.sequelize.query(`
        INSERT INTO "Lessons" ("courseId", title, position, "materialKey")
        VALUES (:courseId, :title, :position, :materialKey)
        ON CONFLICT ("materialKey") DO NOTHING
      `, { replacements: { courseId: courses[0].id, title: lesson.title, position: position + 1, materialKey: lesson.key } });
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.bulkDelete('Lessons', { materialKey: { [Sequelize.Op.in]: lessons.map(({ key }) => key) } });
  },
};
