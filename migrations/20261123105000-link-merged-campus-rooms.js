module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        ALTER TABLE "CampusRooms" ADD COLUMN "mergedIntoId" integer REFERENCES "CampusRooms"(id) ON DELETE RESTRICT,
          ADD CONSTRAINT campus_rooms_alias CHECK ("mergedIntoId" IS NULL OR (id <> "mergedIntoId" AND NOT enabled));
        CREATE INDEX campus_rooms_merge_target_idx ON "CampusRooms" ("mergedIntoId") WHERE "mergedIntoId" IS NOT NULL;
      `, { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM "CampusRooms" WHERE "mergedIntoId" IS NOT NULL) THEN
            RAISE EXCEPTION 'Rollback would remove the links of merged rooms';
          END IF;
        END $$;
        ALTER TABLE "CampusRooms" DROP COLUMN "mergedIntoId";
      `, { transaction });
    });
  },
};
