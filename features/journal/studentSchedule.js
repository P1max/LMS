const { roomLabel } = require('../facilities/store');
const { rows } = require('../academic/store');

function studentSchedulePredicate(meeting) {
  return `((${meeting}."groupId" = :groupId AND (${meeting}.subgroup IS NULL OR ${meeting}.subgroup = :subgroup)) OR (${meeting}."groupId" IS NULL AND EXISTS (
    SELECT 1 FROM "Enrollments" enrollment
    WHERE enrollment."userId" = :userId AND enrollment."courseId" = ${meeting}."courseId"
  )))`;
}

const studentMeetings = `
  SELECT meeting.id, meeting.title, course.title AS "courseTitle", meeting."startsAt",
    meeting."durationMinutes", meeting.subgroup, ${roomLabel('room', 'building')} AS room, meeting."cancelledAt",
    record.attendance, record.grade,
    ${studentSchedulePredicate('meeting')} AS "inCurrentSchedule"
  FROM "ClassMeetings" meeting
  JOIN "CampusRooms" room ON room.id = meeting."roomId"
  JOIN "CampusBuildings" building ON building.id = room."buildingId"
  JOIN "Courses" course ON course.id = meeting."courseId"
  LEFT JOIN "ClassRecords" record ON record."meetingId" = meeting.id AND record."studentId" = :userId
`;

async function dashboardForStudent({ id, groupId, subgroup }) {
  const [dashboard] = await rows(`
    WITH visible AS MATERIALIZED (
      SELECT * FROM (${studentMeetings}) meetings
      WHERE "inCurrentSchedule" OR attendance IS NOT NULL OR grade IS NOT NULL
    ), upcoming AS (
      SELECT id, title, "courseTitle", "startsAt", "durationMinutes", room, subgroup,
        "startsAt" <= now() AS "inProgress"
      FROM visible
      WHERE "inCurrentSchedule" AND "cancelledAt" IS NULL
        AND "startsAt" + make_interval(mins => "durationMinutes") > now()
      ORDER BY "startsAt", id
      LIMIT 5
    ), grades AS (
      SELECT visible.id, title, "courseTitle", "startsAt", visible.grade,
        COALESCE(change."createdAt", "startsAt") AS "gradedAt"
      FROM visible
      LEFT JOIN LATERAL (
        SELECT "createdAt" FROM "JournalChanges"
        WHERE "studentId" = :userId AND "meetingId" = visible.id AND grade IS DISTINCT FROM "previousGrade"
        ORDER BY id DESC LIMIT 1
      ) change ON true
      WHERE visible.grade IS NOT NULL AND "cancelledAt" IS NULL
      ORDER BY "gradedAt" DESC, visible.id DESC LIMIT 5
    ), absence_window AS (
      SELECT id, title, "courseTitle", "startsAt", attendance FROM visible
      WHERE "cancelledAt" IS NULL AND "startsAt" <= now() AND "startsAt" >= now() - interval '30 days'
        AND attendance IN ('absent', 'excused')
    ), absences AS (
      SELECT * FROM absence_window ORDER BY "startsAt" DESC, id DESC LIMIT 4
    )
    SELECT COALESCE((SELECT json_agg(upcoming ORDER BY "startsAt", id) FROM upcoming), '[]'::json) AS upcoming,
      COALESCE((SELECT json_agg(grades ORDER BY "gradedAt" DESC, id DESC) FROM grades), '[]'::json) AS grades,
      COALESCE((SELECT json_agg(absences ORDER BY "startsAt" DESC, id DESC) FROM absences), '[]'::json) AS absences,
      (SELECT count(*)::integer FROM absence_window WHERE attendance = 'absent') AS "unexcusedCount",
      (SELECT count(*)::integer FROM absence_window WHERE attendance = 'excused') AS "excusedCount"
  `, { userId: id, groupId, subgroup });
  return dashboard;
}

async function calendarForStudent({ id, groupId, subgroup }) {
  return rows(`
    SELECT id, title, "courseTitle", "startsAt", "durationMinutes", room
    FROM (${studentMeetings}) meetings
    WHERE "inCurrentSchedule" AND "cancelledAt" IS NULL
      AND "startsAt" + make_interval(mins => "durationMinutes") > now()
      AND "startsAt" < now() + interval '90 days'
    ORDER BY "startsAt", id
  `, { userId: id, groupId, subgroup });
}

module.exports = { studentSchedulePredicate, dashboardForStudent, calendarForStudent };
