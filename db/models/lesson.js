'use strict';

module.exports = (sequelize, DataTypes) => {
  const Lesson = sequelize.define('Lesson', {
    courseId: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(100), allowNull: false },
    description: { type: DataTypes.STRING(500), allowNull: false },
    orderNumber: { type: DataTypes.INTEGER, allowNull: false },
    durationMinutes: { type: DataTypes.INTEGER, allowNull: false },
  });

  Lesson.associate = ({ Course }) => {
    Lesson.belongsTo(Course, { foreignKey: 'courseId' });
  };

  return Lesson;
};
