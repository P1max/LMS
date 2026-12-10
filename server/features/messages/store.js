const { rows, fail, validId } = require('../academic/store');

const conversationKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);

// Кому можно писать: администратор — всем; студенты одной группы — друг другу;
// преподаватель — студентам групп, которые он ведёт, и другим сотрудникам.
const contactsQuery = `
  SELECT other.id, COALESCE(NULLIF(other."displayName", ''), other.email) AS name, other.role,
    academic_group.name AS "groupName", COALESCE(academic_group."leaderId" = other.id, false) AS "isGroupLeader"
  FROM "Users" me JOIN "Users" other ON other.id <> me.id
  LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = other."groupId"
  WHERE me.id = :userId AND (
    me.role = 'admin' OR other.role = 'admin'
    OR (me.role = 'student' AND other.role = 'student' AND me."groupId" IS NOT NULL AND other."groupId" = me."groupId")
    OR (me.role = 'teacher' AND other.role = 'teacher')
    OR (me.role = 'teacher' AND other.role = 'student' AND EXISTS (
      SELECT 1 FROM "TeachingAssignments" assignment WHERE assignment."teacherId" = me.id AND assignment."groupId" = other."groupId"))
    OR (me.role = 'student' AND other.role = 'teacher' AND EXISTS (
      SELECT 1 FROM "TeachingAssignments" assignment WHERE assignment."teacherId" = other.id AND assignment."groupId" = me."groupId"))
  )
`;

function contacts(userId) {
  return rows(`${contactsQuery} ORDER BY other.role = 'student', name LIMIT 500`, { userId });
}

async function requireContact(userId, otherId, transaction) {
  if (!validId(otherId)) fail(400, 'Выберите собеседника');
  const [contact] = await rows(`${contactsQuery} AND other.id = :otherId`, { userId, otherId: Number(otherId) }, transaction);
  if (!contact) fail(403, 'Этому пользователю нельзя написать');
  return contact;
}

function publicDirect(message) {
  return {
    id: String(message._id), fromId: message.fromId, toId: message.toId, text: message.text,
    createdAt: message.createdAt, readAt: message.readAt,
  };
}

module.exports = { conversationKey, contacts, requireContact, publicDirect };
