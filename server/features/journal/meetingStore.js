const { fail, rows } = require('../academic/store');
const { notifyNewMeetings } = require('../notifications/store');

const { roomLabel, meetingEnd } = require('../facilities/store');
const { parseScheduleInstant } = require('./scheduleTime');
const { subgroupValue, subgroupOverlap } = require('./subgroups');
const resourceLabels = { group: 'группе', room: 'аудитории', teacher: 'преподавателю' };

function meetingFields(body) {
  const { durationMinutes } = body ?? {};
  const startsAt = parseScheduleInstant(body?.startsAt);
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 120 || !startsAt ||
      !Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480) {
    fail(400, 'Проверьте тему (до 120 символов), дату и длительность от 5 до 480 минут');
  }
  return { title, startsAt, durationMinutes, subgroup: subgroupValue(body?.subgroup) };
}

function storedOverlaps(meetings, transaction, limit = 8) {
  return rows(`
    SELECT candidate.number, conflict.*
    FROM jsonb_to_recordset(CAST(:meetings AS jsonb)) candidate(
      number int, id int, "groupId" int, subgroup int, "courseId" int, "teacherId" int,
      title text, "roomId" int, "startsAt" timestamptz, "durationMinutes" int
    )
    CROSS JOIN LATERAL (
      SELECT other.id, other.title, ${roomLabel('room', 'building')} AS room, other."startsAt", 'meeting' AS kind,
        array_remove(ARRAY[
          CASE WHEN other."groupId" = candidate."groupId" AND ${subgroupOverlap('other', 'candidate')} THEN 'group' END,
          CASE WHEN other."roomId" = candidate."roomId" THEN 'room' END,
          CASE WHEN assigned."teacherId" = candidate."teacherId" THEN 'teacher' END
        ], NULL) AS resources,
        (other."groupId" = candidate."groupId" AND other."courseId" = candidate."courseId"
          AND other."startsAt" = candidate."startsAt" AND other."durationMinutes" = candidate."durationMinutes"
          AND other.title = candidate.title AND other."roomId" = candidate."roomId"
          AND other.subgroup IS NOT DISTINCT FROM candidate.subgroup) AS identical
      FROM "ClassMeetings" other
      JOIN "CampusRooms" room ON room.id = other."roomId"
      JOIN "CampusBuildings" building ON building.id = room."buildingId"
      LEFT JOIN "TeachingAssignments" assigned
        ON assigned."groupId" = other."groupId" AND assigned."courseId" = other."courseId"
      WHERE other.id <> COALESCE(candidate.id, 0) AND other."cancelledAt" IS NULL
        AND other."startsAt" > candidate."startsAt" - interval '480 minutes'
        AND other."startsAt" < ${meetingEnd('candidate')}
        AND candidate."startsAt" < ${meetingEnd('other')}
        AND ((other."groupId" = candidate."groupId" AND ${subgroupOverlap('other', 'candidate')}) OR assigned."teacherId" = candidate."teacherId"
          OR other."roomId" = candidate."roomId")
      UNION ALL
      SELECT closure.id, closure.reason, ${roomLabel('room', 'building')} AS room, closure."startsAt",
        'closure' AS kind, ARRAY['room']::text[] AS resources, false AS identical
      FROM "RoomClosures" closure
      JOIN "CampusRooms" room ON room.id = closure."roomId"
      JOIN "CampusBuildings" building ON building.id = room."buildingId"
      WHERE closure."roomId" = candidate."roomId" AND closure."cancelledAt" IS NULL
        AND closure."startsAt" < ${meetingEnd('candidate')} AND closure."endsAt" > candidate."startsAt"
      ORDER BY identical DESC NULLS LAST, "startsAt", id LIMIT :limit
    ) conflict
    ORDER BY candidate.number, conflict.identical DESC NULLS LAST, conflict."startsAt", conflict.id
  `, { meetings: JSON.stringify(meetings), limit }, transaction);
}

function conflictMessage(conflict) {
  if (conflict.kind === 'closure') return `Аудитория закрыта: «${conflict.title}»`;
  return `Пересечение по ${conflict.resources.map((key) => resourceLabels[key]).join(', ')} с занятием «${conflict.title}»`;
}

async function checkConflict(meeting, transaction) {
  const [conflict] = await storedOverlaps([meeting], transaction, 1);
  if (conflict) fail(409, conflictMessage(conflict));
}

async function createMeetings(meetings, transaction) {
  const added = await rows(`
    INSERT INTO "ClassMeetings" ("courseId", "groupId", title, "startsAt", "durationMinutes", room, "roomId", subgroup, "seriesId")
    SELECT "courseId", "groupId", title, "startsAt", "durationMinutes", room, "roomId", subgroup, "seriesId"
    FROM jsonb_to_recordset(CAST(:meetings AS jsonb)) meeting(
      "courseId" int, "groupId" int, title text, "startsAt" timestamptz, "durationMinutes" int, room text, "roomId" int, subgroup int, "seriesId" int
    )
    RETURNING id, "groupId", "courseId", subgroup
  `, { meetings: JSON.stringify(meetings) }, transaction);
  await notifyNewMeetings(added, transaction);
  return added;
}

module.exports = { meetingFields, resourceLabels, storedOverlaps, conflictMessage, checkConflict, createMeetings };
