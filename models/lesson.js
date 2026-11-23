module.exports = (sequelize, DataTypes) => sequelize.define('Lesson', {
  courseId: { type: DataTypes.INTEGER, allowNull: false },
  title: { type: DataTypes.STRING, allowNull: false },
  position: { type: DataTypes.INTEGER, allowNull: false },
  materialKey: { type: DataTypes.STRING, allowNull: false, unique: true },
}, { timestamps: false });
