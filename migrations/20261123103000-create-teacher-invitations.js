module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        CREATE TABLE "TeacherInvitations" (
          id serial PRIMARY KEY,
          email varchar(254) NOT NULL,
          "secretHash" char(64) NOT NULL UNIQUE,
          "invitedBy" integer NOT NULL REFERENCES "Users"(id),
          "createdAt" timestamptz NOT NULL DEFAULT now(),
          "expiresAt" timestamptz NOT NULL,
          "redeemedAt" timestamptz,
          "revokedAt" timestamptz,
          CHECK ("redeemedAt" IS NULL OR "revokedAt" IS NULL)
        );
        CREATE UNIQUE INDEX teacher_invitations_pending_email_idx ON "TeacherInvitations" (email)
          WHERE "redeemedAt" IS NULL AND "revokedAt" IS NULL;
      `, { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.dropTable('TeacherInvitations');
  },
};
