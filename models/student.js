'use strict';

module.exports = (sequelize, DataTypes) => sequelize.define('Student', {
  fullName: { type: DataTypes.STRING(80), allowNull: false },
  email: { type: DataTypes.STRING(254), allowNull: false },
  group: { type: DataTypes.STRING(30), allowNull: false },
});
