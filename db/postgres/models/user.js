const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class User extends Model {
    static associate() {}
  }

  User.init(
    {
      email: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        validate: {
          isEmail: true,
          notEmpty: true,
        },
      },
      passwordHash: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      displayName: { type: DataTypes.STRING(90), allowNull: true },
      sessionVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      emailVerifiedAt: { type: DataTypes.DATE, allowNull: true },
      subgroup: { type: DataTypes.SMALLINT, allowNull: true },
      groupId: { type: DataTypes.INTEGER, allowNull: true },
      role: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'student',
        validate: {
          isIn: [['student', 'teacher', 'admin']],
        },
      },
    },
    {
      sequelize,
      modelName: 'User',
    },
  );

  return User;
};
