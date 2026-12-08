module.exports = (sequelize, DataTypes) => sequelize.define('Enrollment', {
  courseId: { type: DataTypes.INTEGER, allowNull: false },
  userId: { type: DataTypes.INTEGER, allowNull: false },
}, {
  updatedAt: false,
  indexes: [{ unique: true, fields: ['courseId', 'userId'] }],
});
