const { fail, rows } = require('../academic/store');
const { notifyNewMeetings } = require('../notifications/store');

const cleanText = (value) => typeof value === 'string' ? value.trim() : '';
const roomKey = (room) => room.trim().replace(/\s+/g, ' ').toLowerCase();
const roomSql = (field) => `lower(btrim(regexp_replace(${field}, '[[:space:]]+', ' ', 'g')))`;
const resourceLabels = { group: 'группе', room: 'аудитории', teacher: 'преподавателю' };

function meetingFields(body) {
  const { startsAt, durationMinutes } = body ?? {};
  const title = cleanText(body?.title);
  const room = cleanText(body?.room).replace(/\s+/g, ' ');
  if (!title || title.length > 120 || !room || room.length > 80 ||
      typeof startsAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(startsAt) ||
      !Number.isFinite(Date.parse(startsAt)) || new Date(startsAt).toISOString() !== startsAt ||
      !Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
    fail(400, 'Проверьте тему (до 120 символов), дату, аудиторию (до 80 символов) и длительность от 5 до 480 минут');
  }
  return { title, room, startsAt, durationMinutes };
}

function storedOverlaps(meetings, transaction) {
  return rows(`
    SELECT candidate.number, conflict.*
    FROM jsonb_to_recordset(CAST(:meetings AS jsonb)) candidate(
      number int, id int, "groupId" int, "courseId" int, "teacherId" int,
      title text, room text, "startsAt" timestamptz, "durationMinutes" int
    )
    CROSS JOIN LATERAL (
      SELECT other.id, other.title, other.room, other."startsAt",
        array_remove(ARRAY[
          CASE WHEN other."groupId" = candidate."groupId" THEN 'group' END,
          CASE WHEN ${roomSql('other.room')} = ${roomSql('candidate.room')} THEN 'room' END,
          CASE WHEN assigned."teacherId" = candidate."teacherId" THEN 'teacher' END
        ], NULL) AS resources,
        (other."groupId" = candidate."groupId" AND other."courseId" = candidate."courseId"
          AND other."startsAt" = candidate."startsAt" AND other."durationMinutes" = candidate."durationMinutes"
          AND other.title = candidate.title AND ${roomSql('other.room')} = ${roomSql('candidate.room')}) AS identical
      FROM "ClassMeetings" other LEFT JOIN "TeachingAssignments" assigned
        ON assigned."groupId" = other."groupId" AND assigned."courseId" = other."courseId"
      WHERE other.id <> COALESCE(candidate.id, 0) AND other."cancelledAt" IS NULL
        AND other."startsAt" < candidate."startsAt" + make_interval(mins => candidate."durationMinutes")
        AND candidate."startsAt" < other."startsAt" + make_interval(mins => other."durationMinutes")
        AND (other."groupId" = candidate."groupId" OR assigned."teacherId" = candidate."teacherId"
          OR ${roomSql('other.room')} = ${roomSql('candidate.room')})
      ORDER BY identical DESC NULLS LAST, other."startsAt", other.id LIMIT 8
    ) conflict
    ORDER BY candidate.number, conflict.identical DESC NULLS LAST, conflict."startsAt", conflict.id
  `, { meetings: JSON.stringify(meetings) }, transaction);
}

async function checkConflict(meeting, transaction) {
  const [conflict] = await storedOverlaps([meeting], transaction);
  if (conflict) fail(409, `Пересечение по ${conflict.resources.map((key) => resourceLabels[key]).join(', ')} с занятием «${conflict.title}»`);
}

async function createMeetings(meetings, transaction) {
  const added = await rows(`
    INSERT INTO "ClassMeetings" ("courseId", "groupId", title, "startsAt", "durationMinutes", room)
    SELECT "courseId", "groupId", title, "startsAt", "durationMinutes", room
    FROM jsonb_to_recordset(CAST(:meetings AS jsonb)) meeting(
      "courseId" int, "groupId" int, title text, "startsAt" timestamptz, "durationMinutes" int, room text
    )
    RETURNING id, "groupId", "courseId"
  `, { meetings: JSON.stringify(meetings) }, transaction);
  await notifyNewMeetings(added, transaction);
  return added;
}

module.exports = { meetingFields, roomKey, resourceLabels, storedOverlaps, checkConflict, createMeetings };
