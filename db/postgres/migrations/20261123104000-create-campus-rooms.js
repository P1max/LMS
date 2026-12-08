module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        CREATE TABLE "CampusBuildings" (
          id serial PRIMARY KEY,
          name varchar(80) NOT NULL,
          address varchar(180) NOT NULL DEFAULT '',
          "legacy" boolean NOT NULL DEFAULT false
        );
        CREATE UNIQUE INDEX campus_buildings_name_idx ON "CampusBuildings" (lower(name));

        CREATE TABLE "CampusRooms" (
          id serial PRIMARY KEY,
          "buildingId" integer NOT NULL REFERENCES "CampusBuildings"(id) ON DELETE RESTRICT,
          number varchar(80) NOT NULL,
          capacity integer CHECK (capacity BETWEEN 1 AND 3000),
          equipment varchar(200) NOT NULL DEFAULT '',
          enabled boolean NOT NULL DEFAULT true,
          "legacyLabel" text
        );
        CREATE UNIQUE INDEX campus_rooms_building_number_idx ON "CampusRooms" ("buildingId", lower(number));

        ALTER TABLE "ClassMeetings" ADD COLUMN "roomId" integer REFERENCES "CampusRooms"(id) ON DELETE RESTRICT,
          ALTER COLUMN room TYPE text;
        WITH legacy_building AS (
          INSERT INTO "CampusBuildings" (name, "legacy")
          SELECT 'Без корпуса', true WHERE EXISTS (SELECT 1 FROM "ClassMeetings")
          RETURNING id
        ), normalized AS (
          SELECT btrim(regexp_replace(room, '[[:space:]]+', ' ', 'g')) AS number
          FROM "ClassMeetings"
        )
        INSERT INTO "CampusRooms" ("buildingId", number, "legacyLabel")
        SELECT legacy_building.id, COALESCE(NULLIF(MIN(number), ''), 'Без названия'), lower(number)
        FROM normalized CROSS JOIN legacy_building GROUP BY legacy_building.id, lower(number);

        UPDATE "ClassMeetings" meeting SET "roomId" = room.id
        FROM "CampusRooms" room WHERE room."legacyLabel" = lower(btrim(regexp_replace(meeting.room, '[[:space:]]+', ' ', 'g')));
        ALTER TABLE "ClassMeetings" ALTER COLUMN "roomId" SET NOT NULL;
        CREATE INDEX class_meetings_room_start_idx ON "ClassMeetings" ("roomId", "startsAt") WHERE "cancelledAt" IS NULL;

        CREATE TABLE "RoomClosures" (
          id serial PRIMARY KEY,
          "roomId" integer NOT NULL REFERENCES "CampusRooms"(id) ON DELETE RESTRICT,
          "startsAt" timestamptz NOT NULL,
          "endsAt" timestamptz NOT NULL CHECK ("endsAt" > "startsAt"),
          reason varchar(120) NOT NULL,
          "createdBy" integer NOT NULL REFERENCES "Users"(id) ON DELETE RESTRICT,
          "cancelledAt" timestamptz
        );
        CREATE INDEX room_closures_window_idx ON "RoomClosures" ("roomId", "startsAt", "endsAt") WHERE "cancelledAt" IS NULL;
      `, { transaction });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(`
        DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM "RoomClosures") OR EXISTS (SELECT 1 FROM "CampusRooms" WHERE "legacyLabel" IS NULL) THEN
            RAISE EXCEPTION 'Rollback would discard the campus room directory';
          END IF;
        END $$;
        DROP TABLE "RoomClosures";
        ALTER TABLE "ClassMeetings" DROP COLUMN "roomId";
        DROP TABLE "CampusRooms";
        DROP TABLE "CampusBuildings";
      `, { transaction });
    });
  },
};
