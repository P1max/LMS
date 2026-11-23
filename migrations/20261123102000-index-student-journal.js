module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        CREATE INDEX class_records_student_meeting_idx ON "ClassRecords" ("studentId", "meetingId");
        CREATE INDEX journal_changes_student_grade_idx ON "JournalChanges" ("studentId", "meetingId", id DESC)
          WHERE grade IS DISTINCT FROM "previousGrade";
      `, { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        DROP INDEX journal_changes_student_grade_idx;
        DROP INDEX class_records_student_meeting_idx;
      `, { transaction });
    });
  },
};
