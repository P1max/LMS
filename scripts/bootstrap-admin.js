const { hashPassword } = require('../server/features/accounts/passwordHash');
const { User, sequelize } = require('../db/postgres/models');

async function bootstrapAdmin() {
  const email = (process.env.LMS_ADMIN_EMAIL || 'admin@lms.local').trim().toLowerCase();
  const password = process.env.LMS_ADMIN_PASSWORD || '';
  try {
    if (!password) return;
    if (password.length < 12 || Buffer.byteLength(password) > 72) {
      throw new Error('LMS_ADMIN_PASSWORD must have at least 12 characters and at most 72 bytes');
    }
    const existing = await User.findOne({ where: { email } });
    if (existing) {
      if (existing.role !== 'admin') throw new Error('LMS_ADMIN_EMAIL belongs to a non-admin account');
      return;
    }
    const passwordHash = await hashPassword(email, password);
    await User.create({ email, passwordHash, role: 'admin' });
  } finally {
    await sequelize.close();
  }
}

bootstrapAdmin().catch((error) => {
  console.error('Unable to initialize administrator:', error.message);
  process.exitCode = 1;
});
