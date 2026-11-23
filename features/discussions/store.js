const { publishedLessons } = require('../materials/reader');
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
    SELECT actor.id, actor."sessionVersion" FROM "Users" actor
    JOIN "TeachingAssignments" assignment ON assignment."groupId" = :groupId AND assignment."courseId" = :courseId
    WHERE actor.id IN (:userIds)
      AND (actor.role = 'admin' OR (actor.role = 'teacher' AND actor.id = assignment."teacherId")
        OR (actor.role = 'student' AND actor."groupId" = assignment."groupId"))
  `, { ...room, userIds }, transaction);
}

async function discussionLessons({ groupId, courseId }, transaction) {
  const lessons = await rows(`
    SELECT id, position, title, "materialKey", "groupId" FROM "Lessons"
    WHERE "courseId" = :courseId AND ("groupId" IS NULL OR "groupId" = :groupId)
    ORDER BY "groupId" NULLS FIRST, position
  `, { groupId, courseId }, transaction);
  const common = lessons.filter((lesson) => lesson.groupId === null);
  const scoped = await publishedLessons(lessons.filter((lesson) => lesson.groupId !== null));
  return [...common, ...scoped].map(({ id, title }) => ({ id, title }));
}

function publicMessage(message) {
  return {
    id: String(message._id), lessonId: message.lessonId ?? null, authorId: message.authorId, author: message.author,
    authorRole: message.authorRole, text: message.text, createdAt: message.createdAt,
  };
}

module.exports = { discussionRooms, requireDiscussion, allowedRecipients, publicMessage, discussionLessons };
