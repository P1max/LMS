const { rows, fail, validId } = require('../academic/store');

const roomsQuery = `
  SELECT assignment."groupId", assignment."courseId", academic_group.name AS "groupName",
    course.title AS "courseTitle"
  FROM "TeachingAssignments" assignment
  JOIN "Courses" course ON course.id = assignment."courseId" AND course.status = 'published'
  JOIN "AcademicGroups" academic_group ON academic_group.id = assignment."groupId"
  JOIN "Users" actor ON actor.id = :userId
  WHERE (actor.role = 'admin' OR (actor.role = 'teacher' AND actor.id = assignment."teacherId")
    OR (actor.role = 'student' AND actor."groupId" = assignment."groupId"))
`;

function discussionRooms(userId) {
  return rows(`${roomsQuery} ORDER BY academic_group.name, course.title`, { userId });
}

async function requireDiscussion(userId, group, course, transaction) {
  if (!validId(group) || !validId(course)) fail(400, 'Проверьте группу и курс');
  const groupId = Number(group);
  const courseId = Number(course);
  const [room] = await rows(`${roomsQuery} AND assignment."groupId" = :groupId AND assignment."courseId" = :courseId`,
    { userId, groupId, courseId }, transaction);
  if (!room) fail(403, 'Обсуждение этой группы недоступно');
  return room;
}

function allowedRecipients(room, userIds, transaction) {
  return rows(`
    SELECT actor.id FROM "Users" actor
    JOIN "TeachingAssignments" assignment ON assignment."groupId" = :groupId AND assignment."courseId" = :courseId
    WHERE actor.id IN (:userIds)
      AND (actor.role = 'admin' OR (actor.role = 'teacher' AND actor.id = assignment."teacherId")
        OR (actor.role = 'student' AND actor."groupId" = assignment."groupId"))
  `, { ...room, userIds }, transaction);
}

function publicMessage(message) {
  return {
    id: String(message._id), authorId: message.authorId, author: message.author,
    authorRole: message.authorRole, text: message.text, createdAt: message.createdAt,
  };
}

module.exports = { discussionRooms, requireDiscussion, allowedRecipients, publicMessage };
