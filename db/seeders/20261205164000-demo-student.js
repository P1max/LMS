'use strict';

const { hashPassword } = require('../../services/auth/passwordService');

const email = 'student@lms.local';

module.exports = {
  async up(queryInterface) {
    const now = new Date();
    const passwordHash = await hashPassword(email, 'Student123!');
    await queryInterface.bulkInsert('Users', [
      { email, passwordHash, role: 'student', createdAt: now, updatedAt: now },
    ], { ignoreDuplicates: true });
  },

  async down(queryInterface) {
    await queryInterface.bulkDelete('Users', { email, role: 'student' });
  },
};
