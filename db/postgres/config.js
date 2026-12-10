require('dotenv').config({ quiet: true });

const commonConfig = {
  use_env_variable: 'DATABASE_URL',
  dialect: 'postgres',
  logging: false,
  // Внешний адрес облачного PostgreSQL (Render) принимает только TLS-подключения.
  dialectOptions: process.env.DATABASE_SSL === 'true' ? { ssl: { require: true, rejectUnauthorized: false } } : {},
  seederStorage: process.env.NODE_ENV === 'production' ? 'sequelize' : 'none',
};

module.exports = {
  development: commonConfig,
  test: commonConfig,
  production: commonConfig,
};
