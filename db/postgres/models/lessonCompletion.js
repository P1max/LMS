module.exports = (sequelize, DataTypes) => sequelize.define('LessonCompletion', {
  lessonId: { type: DataTypes.INTEGER, allowNull: false },
  enrollmentId: { type: DataTypes.INTEGER, allowNull: false },
}, {
  updatedAt: false,
  indexes: [{ unique: true, fields: ['enrollmentId', 'lessonId'] }],
});
