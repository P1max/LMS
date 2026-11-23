const { rows } = require('../academic/store');

function notifyJournal(userId, meetingId, transaction) {
  return rows(`INSERT INTO "Notifications" ("userId", "meetingId", kind) VALUES (:userId, :meetingId, 'journal')`, { userId, meetingId }, transaction);
}

function notifySchedule(meeting, kind, transaction) {
  return rows(`
    INSERT INTO "Notifications" ("userId", "meetingId", kind)
    SELECT student.id, :meetingId, :kind FROM "Users" student
    WHERE student.role = 'student' AND (
      student."groupId" = :groupId
      OR (:groupId IS NULL AND EXISTS (
        SELECT 1 FROM "Enrollments" enrollment WHERE enrollment."userId" = student.id AND enrollment."courseId" = :courseId
      ))
    )
  `, { meetingId: meeting.id, groupId: meeting.groupId, courseId: meeting.courseId, kind }, transaction);
}

function notifyNewMeetings(meetings, transaction) {
  return rows(`
    INSERT INTO "Notifications" ("userId", "meetingId", kind)
    SELECT student.id, meeting.id, 'scheduled'
    FROM jsonb_to_recordset(CAST(:meetings AS jsonb)) meeting(id int, "groupId" int)
    JOIN "Users" student ON student."groupId" = meeting."groupId" AND student.role = 'student'
  `, { meetings: JSON.stringify(meetings) }, transaction);
}

module.exports = { notifyJournal, notifySchedule, notifyNewMeetings };
