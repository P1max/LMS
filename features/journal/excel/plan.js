const { createHmac } = require('node:crypto');
const { DateTime } = require('luxon');
const { zone } = require('./workbook');
const { rows, validId } = require('../../academic/store');
const { meetingFields, resourceLabels, storedOverlaps } = require('../meetingStore');

const { sameGroupAudience } = require('../subgroups');
const { roomCatalog, matchRoom, roomLabel } = require('../../facilities/store');

const assignmentsQuery = `
  SELECT academic_group.id AS "groupId", academic_group.name AS "groupName",
    course.id AS "courseId", course.title AS "courseTitle", teacher.id AS "teacherId",
    teacher.email AS "teacherEmail",
    (SELECT count(*)::int FROM "Users" student WHERE student.role = 'student' AND student."groupId" = academic_group.id) AS "groupSize",
    (SELECT count(*)::int FROM "Users" student WHERE student."groupId" = academic_group.id AND student.subgroup = 1) AS "subgroup1Size",
    (SELECT count(*)::int FROM "Users" student WHERE student."groupId" = academic_group.id AND student.subgroup = 2) AS "subgroup2Size"
  FROM "TeachingAssignments" assignment
  JOIN "AcademicGroups" academic_group ON academic_group.id = assignment."groupId"
  JOIN "Courses" course ON course.id = assignment."courseId" AND course.status = 'published'
  JOIN "Users" teacher ON teacher.id = assignment."teacherId" AND teacher.role = 'teacher'
`;
const pairKey = (name, id) => `${name.trim().toLowerCase()}\0${id}`;
const matchKey = (meeting) => JSON.stringify([
  meeting.groupId, meeting.subgroup, meeting.courseId, meeting.startsAt, meeting.durationMinutes, meeting.title, meeting.roomId,
]);

function assignments(transaction) {
  return rows(`${assignmentsQuery} ORDER BY academic_group.name, course.title, course.id`, {}, transaction);
}

function exportedMeetings(from, until, groupId) {
  return rows(`
    SELECT scheduled."groupName", scheduled."courseId", scheduled."courseTitle",
      meeting.title, ${roomLabel('room', 'building')} AS room, meeting."roomId", meeting.subgroup, meeting."startsAt", meeting."durationMinutes"
    FROM "ClassMeetings" meeting
    JOIN "CampusRooms" room ON room.id = meeting."roomId"
    JOIN "CampusBuildings" building ON building.id = room."buildingId"
    JOIN (${assignmentsQuery}) scheduled ON scheduled."groupId" = meeting."groupId" AND scheduled."courseId" = meeting."courseId"
    WHERE meeting."cancelledAt" IS NULL AND meeting."startsAt" >= :from AND meeting."startsAt" < :until
      AND (:groupId IS NULL OR meeting."groupId" = :groupId)
    ORDER BY meeting."startsAt", meeting.id
    LIMIT 5001
  `, { from, until, groupId });
}

function sheetConflict(first, second) {
  const firstStart = Date.parse(first.startsAt);
  const secondStart = Date.parse(second.startsAt);
  if (firstStart >= secondStart + second.durationMinutes * 60000 || secondStart >= firstStart + first.durationMinutes * 60000) return [];
  return [
    sameGroupAudience(first, second) && 'group',
    first.roomId === second.roomId && 'room',
    first.teacherId === second.teacherId && 'teacher',
  ].filter(Boolean);
}

async function analyze(drafts, userId, transaction) {
  const assigned = await assignments(transaction);
  const rooms = await roomCatalog(transaction);
  const byPair = new Map(assigned.map((item) => [pairKey(item.groupName, item.courseId), item]));
  const report = new Map();
  const seen = new Map();
  const candidates = [];
  for (const row of drafts) {
    const entry = {
      number: row.number, groupName: row.groupName.slice(0, 60), startsAt: row.startsAt,
      title: typeof row.title === 'string' ? row.title.slice(0, 120) : '', room: typeof row.room === 'string' ? row.room.slice(0, 165) : '',
      durationMinutes: Number.isInteger(row.durationMinutes) ? row.durationMinutes : null, status: 'invalid', details: [],
    };
    report.set(row.number, entry);
    try {
      if (row.invalid) throw Object.assign(new Error(row.invalid), { status: 400 });
      const assignment = validId(row.courseId) && byPair.get(pairKey(row.groupName, Number(row.courseId)));
      if (!assignment) {
        entry.details.push('Группа и код курса не найдены среди действующих назначений');
        continue;
      }
      const room = matchRoom(rooms, row.roomId, row.room);
      const meeting = { number: row.number, ...meetingFields(row), ...assignment, roomId: room.id, room: room.label };
      entry.room = room.label;
      entry.subgroup = meeting.subgroup;
      const groupSize = meeting.subgroup === 1 ? assignment.subgroup1Size : meeting.subgroup === 2 ? assignment.subgroup2Size : assignment.groupSize;
      if (room.capacity && room.capacity < groupSize) {
        entry.details.push(`Вместимость ${room.capacity}, зарегистрировано студентов: ${groupSize}`);
      }
      Object.assign(entry, { status: 'ready', courseTitle: assignment.courseTitle, groupName: assignment.groupName, teacherEmail: assignment.teacherEmail });
      const key = matchKey(meeting);
      if (seen.has(key)) {
        entry.status = 'duplicate';
        entry.details.push(`Повтор строки ${seen.get(key)}`);
        continue;
      }
      seen.set(key, row.number);
      candidates.push(meeting);
    } catch (error) {
      if (error.status !== 400) throw error;
      entry.details.push(error.message);
    }
  }

  const existing = await storedOverlaps(candidates, transaction);
  for (const conflict of existing) {
    const entry = report.get(conflict.number);
    if (entry.status === 'existing') continue;
    if (conflict.identical) {
      entry.status = 'existing';
      entry.details = [`Уже есть в журнале · №${conflict.id}`];
      continue;
    }
    entry.status = 'conflict';
    const time = DateTime.fromJSDate(conflict.startsAt, { zone }).toFormat('dd.LL HH:mm');
    if (conflict.kind === 'closure') {
      entry.details.push(`Аудитория закрыта: «${conflict.title}» · ${conflict.room} · ${time}`);
      continue;
    }
    entry.details.push(`Пересечение по ${conflict.resources.map((key) => resourceLabels[key]).join(', ')} с «${conflict.title}» · ${conflict.room} · ${time} · №${conflict.id}`);
  }

  const newMeetings = candidates.filter(({ number }) => report.get(number).status !== 'existing');
  for (let first = 0; first < newMeetings.length; first++) {
    for (let second = first + 1; second < newMeetings.length; second++) {
      const a = newMeetings[first];
      const b = newMeetings[second];
      const overlap = sheetConflict(a, b);
      if (!overlap.length) continue;
      for (const [meeting, other] of [[a, b], [b, a]]) {
        const entry = report.get(meeting.number);
        entry.status = 'conflict';
        if (entry.details.length < 12) {
          entry.details.push(`Пересечение по ${overlap.map((key) => resourceLabels[key]).join(', ')} со строкой ${other.number}`);
        }
      }
    }
  }

  const entries = [...report.values()];
  const summary = { ready: 0, conflict: 0, invalid: 0, duplicate: 0, existing: 0 };
  for (const entry of entries) summary[entry.status]++;
  const ready = candidates.filter(({ number }) => report.get(number).status === 'ready');
  const preview = createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify(['schedule-excel', userId, entries, ready])).digest('hex');
  return { entries, summary, ready, preview };
}

module.exports = { assignments, exportedMeetings, analyze, matchKey, sheetConflict };
