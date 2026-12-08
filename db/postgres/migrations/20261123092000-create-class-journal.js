module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const options = { transaction };
      const id = { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true };
      const reference = (model) => ({
        type: Sequelize.INTEGER, allowNull: false, references: { model, key: 'id' }, onDelete: 'CASCADE',
      });
      await queryInterface.createTable('ClassMeetings', {
        id,
        courseId: reference('Courses'),
        title: { type: Sequelize.STRING(120), allowNull: false },
        startsAt: { type: Sequelize.DATE, allowNull: false },
        durationMinutes: { type: Sequelize.INTEGER, allowNull: false },
        room: { type: Sequelize.STRING(80), allowNull: false },
      }, options);
      await queryInterface.addConstraint('ClassMeetings', {
        fields: ['courseId', 'startsAt'], type: 'unique', name: 'meetings_course_start_unique', ...options,
      });
      await queryInterface.createTable('ClassRecords', {
        id,
        meetingId: reference('ClassMeetings'),
        enrollmentId: reference('Enrollments'),
        attendance: { type: Sequelize.STRING(12) },
        grade: { type: Sequelize.INTEGER },
      }, options);
      await queryInterface.addConstraint('ClassRecords', {
        fields: ['meetingId', 'enrollmentId'], type: 'unique', name: 'records_meeting_student_unique', ...options,
      });
      await queryInterface.addIndex('ClassRecords', ['enrollmentId'], options);
      await queryInterface.sequelize.query(`
        ALTER TABLE "ClassMeetings" ADD CHECK ("durationMinutes" BETWEEN 5 AND 480);
        ALTER TABLE "ClassRecords" ADD CHECK (grade BETWEEN 1 AND 10),
          ADD CHECK (attendance IN ('present', 'absent', 'late', 'excused'));
      `, options);
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('ClassRecords', { transaction });
      await queryInterface.dropTable('ClassMeetings', { transaction });
    });
  },
};
