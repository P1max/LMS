'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE "Courses"
        ADD CONSTRAINT courses_status_allowed
        CHECK (status IN ('draft', 'published', 'archived'))
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeConstraint('Courses', 'courses_status_allowed');
  },
};
