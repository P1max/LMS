const { hashPassword } = require('../../services/auth/passwordService');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const [existingUsers] = await queryInterface.sequelize.query(
      'SELECT id FROM "Users" WHERE email = :email',
      { replacements: { email: 'admin@lms.local' } },
    );

    if (existingUsers.length > 0) {
      return;
    }

    const now = new Date();
    const passwordHash = await hashPassword('admin@lms.local', 'Admin123!');

    await queryInterface.bulkInsert('Users', [
      {
        email: 'admin@lms.local',
        passwordHash,
        role: 'admin',
        createdAt: now,
        updatedAt: now,
      },
    ]);
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete(
      'Users',
      { email: 'admin@lms.local' },
      {},
    );
  },
};
