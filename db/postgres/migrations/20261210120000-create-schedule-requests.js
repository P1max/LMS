module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE TABLE "ScheduleRequests" (
        id serial PRIMARY KEY,
        "teacherId" integer NOT NULL REFERENCES "Users"(id) ON DELETE CASCADE,
        "groupId" integer NOT NULL REFERENCES "AcademicGroups"(id) ON DELETE CASCADE,
        "courseId" integer NOT NULL REFERENCES "Courses"(id) ON DELETE CASCADE,
        title text NOT NULL,
        "startsAt" timestamptz NOT NULL,
        "durationMinutes" integer NOT NULL CHECK ("durationMinutes" BETWEEN 5 AND 480),
        "roomId" integer NOT NULL REFERENCES "CampusRooms"(id),
        subgroup integer CHECK (subgroup IN (1, 2)),
        comment text NOT NULL DEFAULT '',
        status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
        "decisionNote" text NOT NULL DEFAULT '',
        "decidedBy" integer REFERENCES "Users"(id) ON DELETE SET NULL,
        "meetingId" integer REFERENCES "ClassMeetings"(id) ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "decidedAt" timestamptz
      );
      CREATE INDEX schedule_requests_status_idx ON "ScheduleRequests" (status, "createdAt");
      CREATE INDEX schedule_requests_teacher_idx ON "ScheduleRequests" ("teacherId", "createdAt");
    `);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('ScheduleRequests');
  },
};
