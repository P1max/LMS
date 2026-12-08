module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        ALTER TABLE "Users" ADD COLUMN "displayName" varchar(90), ADD COLUMN "emailVerifiedAt" timestamptz;
        CREATE TABLE "UserAvatars" (
          "userId" integer PRIMARY KEY REFERENCES "Users"(id) ON DELETE CASCADE,
          image bytea NOT NULL CHECK (octet_length(image) <= 262144),
          version uuid NOT NULL
        );
      `, { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('UserAvatars', { transaction });
      await queryInterface.removeColumn('Users', 'displayName', { transaction });
      await queryInterface.removeColumn('Users', 'emailVerifiedAt', { transaction });
    });
  },
};
