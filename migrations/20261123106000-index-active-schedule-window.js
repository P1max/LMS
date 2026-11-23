module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE INDEX class_meetings_active_start_idx ON "ClassMeetings" ("startsAt") WHERE "cancelledAt" IS NULL
    `);
  },
  async down(queryInterface) {
    await queryInterface.sequelize.query('DROP INDEX class_meetings_active_start_idx');
  },
};
