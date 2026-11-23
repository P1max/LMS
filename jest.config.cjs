module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/{unit,http}/**/*.test.js'],
  setupFiles: ['<rootDir>/tests/environment.cjs'],
  restoreMocks: true,
};
