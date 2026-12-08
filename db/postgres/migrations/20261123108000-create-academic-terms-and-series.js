module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        CREATE TABLE "AcademicTerms" (
          id serial PRIMARY KEY, name varchar(100) NOT NULL,
          "startsOn" date NOT NULL, "endsOn" date NOT NULL,
          CHECK ("endsOn" >= "startsOn" AND "endsOn" - "startsOn" <= 365)
        );
        CREATE UNIQUE INDEX academic_terms_name_idx ON "AcademicTerms" (lower(name));

        CREATE TABLE "TermExceptions" (
          "termId" integer NOT NULL REFERENCES "AcademicTerms"(id) ON DELETE CASCADE,
          day date NOT NULL, reason varchar(120) NOT NULL,
          PRIMARY KEY ("termId", day)
        );

        CREATE TABLE "ScheduleSeries" (
          id serial PRIMARY KEY,
          "termId" integer NOT NULL REFERENCES "AcademicTerms"(id) ON DELETE RESTRICT,
          "groupId" integer NOT NULL REFERENCES "AcademicGroups"(id) ON DELETE RESTRICT,
          name varchar(100) NOT NULL,
          rules jsonb NOT NULL,
          "createdBy" integer NOT NULL REFERENCES "Users"(id) ON DELETE RESTRICT,
          "createdAt" timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX schedule_series_term_idx ON "ScheduleSeries" ("termId", id DESC);

        ALTER TABLE "ClassMeetings" ADD COLUMN "seriesId" integer REFERENCES "ScheduleSeries"(id) ON DELETE RESTRICT;
        CREATE INDEX class_meetings_series_idx ON "ClassMeetings" ("seriesId") WHERE "seriesId" IS NOT NULL;
      `, { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM "AcademicTerms") THEN RAISE EXCEPTION 'Rollback would remove academic periods'; END IF;
        END $$;
        ALTER TABLE "ClassMeetings" DROP COLUMN "seriesId";
        DROP TABLE "ScheduleSeries";
        DROP TABLE "TermExceptions";
        DROP TABLE "AcademicTerms";
      `, { transaction });
    });
  },
};
