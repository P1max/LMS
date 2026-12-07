'use strict';

const bcrypt = require('bcrypt');

const email = 'student@lms.local';

module.exports = {
  async up(queryInterface) {
    const now = new Date();
    const passwordHash = await bcrypt.hash('Student123!', 10);
    await queryInterface.bulkInsert('Users', [
      { email, passwordHash, role: 'student', createdAt: now, updatedAt: now },
    ], { ignoreDuplicates: true });
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete('Users', { email, role: 'student' });
  },
};
