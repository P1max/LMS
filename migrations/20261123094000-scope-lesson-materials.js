module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.addColumn('Lessons', 'groupId', {
        type: Sequelize.INTEGER,
        references: { model: 'AcademicGroups', key: 'id' },
        onDelete: 'RESTRICT',
      }, { transaction });
      await queryInterface.sequelize.query(`
        ALTER TABLE "Lessons" ALTER COLUMN title DROP NOT NULL,
          ADD CONSTRAINT lessons_title_by_scope CHECK (("groupId" IS NULL) = (title IS NOT NULL));
        CREATE INDEX lessons_group_course_idx ON "Lessons" ("groupId", "courseId");
      `, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM "Lessons" WHERE "groupId" IS NOT NULL) THEN
            RAISE EXCEPTION 'Rollback would discard group lesson references';
          END IF;
        END $$;
        ALTER TABLE "Lessons" DROP CONSTRAINT lessons_title_by_scope,
          ALTER COLUMN title SET NOT NULL, DROP COLUMN "groupId";
      `, { transaction });
    });
  },
};
