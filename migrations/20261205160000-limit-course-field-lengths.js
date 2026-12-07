'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE "Courses"
        ADD CONSTRAINT courses_title_length CHECK (char_length(title) <= 30),
        ADD CONSTRAINT courses_description_length CHECK (char_length(description) <= 50),
        ADD CONSTRAINT courses_teacher_length CHECK (char_length(teacher) <= 25)
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TABLE "Courses"
        DROP CONSTRAINT courses_title_length,
        DROP CONSTRAINT courses_description_length,
        DROP CONSTRAINT courses_teacher_length
    `);
  },
};
