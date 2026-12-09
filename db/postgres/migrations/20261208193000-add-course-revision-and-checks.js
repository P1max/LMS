const checks = {
  courses_id_positive: 'id > 0',
  courses_duration_range: '"durationHours" BETWEEN 1 AND 10000',
  courses_status_allowed: "status IN ('draft', 'published', 'archived')",
  courses_title_not_blank: "title ~ '[^[:space:]]'",
  courses_teacher_not_blank: "teacher ~ '[^[:space:]]'",
  courses_description_length: "description ~ '[^[:space:]]' AND char_length(description) <= 2000",
};

module.exports = {
  async up(queryInterface, Sequelize) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn('Courses', 'version', {
        type: Sequelize.INTEGER, allowNull: false, defaultValue: 0,
      }, { transaction });
      // Apply the checks to new writes without rewriting rows from older labs.
      const clauses = Object.entries(checks).map(([name, rule]) => `ADD CONSTRAINT ${name} CHECK (${rule}) NOT VALID`);
      await sequelize.query(`ALTER TABLE "Courses" ${clauses.join(', ')}`, { transaction });
    });
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      const clauses = Object.keys(checks).map((name) => `DROP CONSTRAINT ${name}`);
      await sequelize.query(`ALTER TABLE "Courses" ${clauses.join(', ')}`, { transaction });
      await queryInterface.removeColumn('Courses', 'version', { transaction });
    });
  },
};
