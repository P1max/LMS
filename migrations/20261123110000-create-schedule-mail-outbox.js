module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        CREATE TABLE "ScheduleMailOutbox" (
          id serial PRIMARY KEY,
          recipient text NOT NULL,
          subject text NOT NULL,
          body text NOT NULL,
          attempts integer NOT NULL DEFAULT 0,
          "availableAt" timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX schedule_mail_available_idx ON "ScheduleMailOutbox" ("availableAt", id);
      `, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('ScheduleMailOutbox');
  },
};
