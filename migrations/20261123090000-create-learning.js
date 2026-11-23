module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const options = { transaction };
      const pk = { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true };
      const date = { type: Sequelize.DATE, allowNull: false };
      const reference = (model) => ({
        type: Sequelize.INTEGER, allowNull: false, references: { model, key: 'id' }, onDelete: 'CASCADE',
      });
      await queryInterface.createTable('Lessons', {
        id: pk, courseId: reference('Courses'),
        title: { type: Sequelize.STRING, allowNull: false },
        position: { type: Sequelize.INTEGER, allowNull: false },
        materialKey: { type: Sequelize.STRING, allowNull: false, unique: true },
      }, options);
      await queryInterface.addConstraint('Lessons', {
        fields: ['courseId', 'position'], type: 'unique', name: 'lessons_course_position_unique', ...options,
      });
      await queryInterface.createTable('Enrollments', {
        id: pk, courseId: reference('Courses'), userId: reference('Users'), createdAt: date,
      }, options);
      await queryInterface.addConstraint('Enrollments', {
        fields: ['courseId', 'userId'], type: 'unique', name: 'enrollments_course_user_unique', ...options,
      });
      await queryInterface.createTable('LessonCompletions', {
        id: pk, lessonId: reference('Lessons'), enrollmentId: reference('Enrollments'), createdAt: date,
      }, options);
      await queryInterface.addConstraint('LessonCompletions', {
        fields: ['enrollmentId', 'lessonId'], type: 'unique', name: 'completions_enrollment_lesson_unique', ...options,
      });
      await queryInterface.addIndex('LessonCompletions', ['lessonId'], options);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const table of ['LessonCompletions', 'Enrollments', 'Lessons']) {
        await queryInterface.dropTable(table, { transaction });
      }
    });
  },
};
