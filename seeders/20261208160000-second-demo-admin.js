const bcrypt = require('bcrypt');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const [existingUsers] = await queryInterface.sequelize.query(
      'SELECT id FROM "Users" WHERE email = :email',
      { replacements: { email: 'admin2@lms.local' } },
    );

    if (existingUsers.length > 0) {
      return;
    }

    const now = new Date();
    const passwordHash = await bcrypt.hash('Admin234!', 10);

    await queryInterface.bulkInsert('Users', [
      {
        email: 'admin2@lms.local',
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
      { email: 'admin2@lms.local' },
      {},
    );
  },
};
