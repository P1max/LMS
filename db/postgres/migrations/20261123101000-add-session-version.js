module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('Users', 'sessionVersion', {
      type: Sequelize.INTEGER, allowNull: false, defaultValue: 0,
    });
  },
  async down(queryInterface) {
    await queryInterface.removeColumn('Users', 'sessionVersion');
  },
};
