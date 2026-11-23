module.exports = (sequelize, DataTypes) => sequelize.define('Lesson', {
  courseId: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING, allowNull: true },
  groupId: { type: DataTypes.INTEGER, allowNull: true },
  position: { type: DataTypes.INTEGER, allowNull: false },
  materialKey: { type: DataTypes.STRING, allowNull: false, unique: true },
}, { timestamps: false });
