module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        ALTER TABLE "Users" ADD COLUMN subgroup smallint,
          ADD CONSTRAINT users_subgroup_scope CHECK (subgroup IS NULL OR (subgroup IN (1, 2) AND role = 'student' AND "groupId" IS NOT NULL));
        ALTER TABLE "ClassMeetings" ADD COLUMN subgroup smallint,
          ADD CONSTRAINT meetings_subgroup_scope CHECK (subgroup IS NULL OR (subgroup IN (1, 2) AND "groupId" IS NOT NULL));
      `, { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM "Users" WHERE subgroup IS NOT NULL)
              OR EXISTS (SELECT 1 FROM "ClassMeetings" WHERE subgroup IS NOT NULL) THEN
            RAISE EXCEPTION 'Rollback would remove subgroup assignments';
          END IF;
        END $$;
        ALTER TABLE "Users" DROP COLUMN subgroup;
        ALTER TABLE "ClassMeetings" DROP COLUMN subgroup;
      `, { transaction });
    });
  },
};
