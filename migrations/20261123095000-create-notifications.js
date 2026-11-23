module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        CREATE TABLE "Notifications" (
          id serial PRIMARY KEY,
          "userId" integer NOT NULL REFERENCES "Users"(id) ON DELETE CASCADE,
          "meetingId" integer REFERENCES "ClassMeetings"(id) ON DELETE SET NULL,
          kind text NOT NULL CHECK (kind IN ('journal', 'scheduled', 'rescheduled', 'cancelled', 'restored')),
          "createdAt" timestamptz NOT NULL DEFAULT now(),
          "readAt" timestamptz
        );
        CREATE INDEX notifications_user_id_idx ON "Notifications" ("userId", id DESC);
        CREATE INDEX notifications_unread_idx ON "Notifications" ("userId") WHERE "readAt" IS NULL;
      `, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('Notifications');
  },
};
