const express = require('express');
const { DateTime } = require('luxon');
const { isAdmin } = require('../../http/middleware/auth');
const { fail, rows } = require('../academic/store');
const { meetingEnd, roomLabel } = require('../facilities/store');
const { subgroupOverlap } = require('./subgroups');
const { scheduleZone } = require('./scheduleTime');

const router = express.Router();

function period({ from, days = '14' }) {
  if (typeof days !== 'string' || !/^\d{1,2}$/.test(days) || Number(days) < 1 || Number(days) > 62 ||
      (from !== undefined && (typeof from !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(from)))) {
    fail(400, 'Выберите дату и период от 1 до 62 дней');
  }
  const start = from === undefined ? DateTime.now().setZone(scheduleZone).startOf('day') : DateTime.fromISO(from, { zone: scheduleZone });
  if (!start.isValid) fail(400, 'Проверьте дату начала');
  return { start, end: start.plus({ days: Number(days) }) };
}

router.get('/', isAdmin, async (req, res) => {
  const { start, end } = period(req.query);
  const data = await rows(`
    WITH schedule AS MATERIALIZED (
      SELECT meeting.id, meeting.title, meeting."startsAt", ${meetingEnd('meeting')} AS "endsAt",
        meeting."roomId", meeting."groupId", meeting.subgroup, academic_group.name AS "groupName", teacher.id AS "teacherId",
        ${roomLabel('room', 'building')} AS room, room.capacity, room.enabled, building."legacy"
      FROM "ClassMeetings" meeting
      JOIN "CampusRooms" room ON room.id = meeting."roomId"
      JOIN "CampusBuildings" building ON building.id = room."buildingId"
      LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = meeting."groupId"
      LEFT JOIN "TeachingAssignments" assignment ON assignment."groupId" = meeting."groupId" AND assignment."courseId" = meeting."courseId"
      LEFT JOIN "Users" teacher ON teacher.id = assignment."teacherId" AND teacher.role = 'teacher'
      WHERE meeting."cancelledAt" IS NULL AND meeting."startsAt" < :end
        AND meeting."startsAt" > CAST(:start AS timestamptz) - interval '480 minutes'
        AND ${meetingEnd('meeting')} > :start
    ), occupied AS MATERIALIZED (
      SELECT meeting.*, resource.kind, resource.id AS "resourceId"
      FROM schedule meeting CROSS JOIN LATERAL (VALUES
        ('room', meeting."roomId"), ('group', meeting."groupId"), ('teacher', meeting."teacherId")
      ) resource(kind, id)
      WHERE resource.id IS NOT NULL
    ), seat_counts AS (
      SELECT "groupId", count(*)::integer AS seats,
        count(*) FILTER (WHERE subgroup = 1)::int AS first, count(*) FILTER (WHERE subgroup = 2)::int AS second FROM "Users"
      WHERE role = 'student' AND "groupId" IN (SELECT "groupId" FROM schedule) GROUP BY "groupId"
    ), issues AS (
      SELECT meeting.id AS "meetingId", meeting.title, meeting."startsAt", meeting."groupName", meeting.room,
        checkup.kind, checkup.detail, NULL::int AS "otherMeetingId"
      FROM schedule meeting LEFT JOIN seat_counts seat_count ON seat_count."groupId" = meeting."groupId"
      CROSS JOIN LATERAL (SELECT CASE meeting.subgroup WHEN 1 THEN seat_count.first WHEN 2 THEN seat_count.second ELSE seat_count.seats END AS seats) size
      CROSS JOIN LATERAL (VALUES
        ('unassigned', meeting."groupId" IS NOT NULL AND meeting."teacherId" IS NULL, NULL::text),
        ('legacy', meeting."legacy", NULL::text),
        ('capacity', size.seats > meeting.capacity, size.seats || ' студентов на ' || meeting.capacity || ' мест'),
        ('closed', NOT meeting.enabled, 'Аудитория выведена из расписания')
      ) checkup(kind, applies, detail)
      WHERE checkup.applies
      UNION ALL
      SELECT meeting.id, meeting.title, meeting."startsAt", meeting."groupName", meeting.room, 'closed', closure.reason, NULL
      FROM schedule meeting JOIN "RoomClosures" closure ON closure."roomId" = meeting."roomId" AND closure."cancelledAt" IS NULL
        AND closure."startsAt" < meeting."endsAt" AND closure."endsAt" > meeting."startsAt"
      UNION ALL
      SELECT meeting.id, meeting.title, meeting."startsAt", meeting."groupName", meeting.room, meeting.kind,
        'Одновременно с «' || other.title || '» · ' || other.room, other.id
      FROM occupied meeting JOIN occupied other ON meeting.kind = other.kind AND meeting."resourceId" = other."resourceId"
        AND (meeting.kind <> 'group' OR ${subgroupOverlap('meeting', 'other')})
        AND meeting.id < other.id AND meeting."startsAt" < other."endsAt" AND other."startsAt" < meeting."endsAt"
    )
    SELECT * FROM issues ORDER BY "startsAt", "meetingId", kind, "otherMeetingId" LIMIT 201
  `, { start: start.toUTC().toISO(), end: end.toUTC().toISO() });
  return res.set('Cache-Control', 'private, no-store').json({
    data: { entries: data.slice(0, 200), truncated: data.length > 200, zone: scheduleZone, from: start.toISODate() },
  });
});

module.exports = router;
