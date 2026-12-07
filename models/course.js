const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Course extends Model {
    static associate({ Lesson }) {
      Course.hasMany(Lesson, { foreignKey: 'courseId' });
    }
  }

  Course.init(
    {
      title: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: { notEmpty: true },
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: false,
        validate: { notEmpty: true },
      },
      teacher: {
        type: DataTypes.STRING,
        allowNull: false,
        validate: { notEmpty: true },
      },
      durationHours: {
        type: DataTypes.DOUBLE,
        allowNull: false,
        validate: { min: 0, max: 10000 },
      },
      status: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'draft',
        validate: { isIn: [['draft', 'published', 'archived']] },
      },
      startDate: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: 'Course',
    },
  );

  return Course;
};
