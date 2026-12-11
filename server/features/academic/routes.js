const express = require('express');
const { ForeignKeyConstraintError } = require('sequelize');
const DiscussionMessage = require('../../../db/mongo/models/discussionMessage');
const { isMongoConnected } = require('../../../db/mongo/db');
const { authenticate, isAdmin } = require('../../http/middleware/auth');
const { subgroupValue } = require('../journal/subgroups');
const { validId, fail, rows, asAdmin } = require('./store');

const { rosterEntries, reviewRoster, addRoster, createPendingAccount } = require('./roster');

const { listInvitations, sendInvitation, revokeInvitation } = require('../accounts/teacherInvitations');

const router = express.Router();
router.use(authenticate, isAdmin);
router.get('/teacher-invitations', listInvitations);
router.post('/teacher-invitations', sendInvitation);
router.delete('/teacher-invitations/:invitationId', revokeInvitation);

router.get('/groups', async (_req, res) => {
  const [groups, assignments] = await Promise.all([
    rows(`SELECT academic_group.id, academic_group.name, academic_group."leaderId",
      count(student.id)::int AS "studentCount",
      count(student.id) FILTER (WHERE student.subgroup = 1)::int AS "subgroup1Count",
      count(student.id) FILTER (WHERE student.subgroup = 2)::int AS "subgroup2Count"
      FROM "AcademicGroups" academic_group LEFT JOIN "Users" student
        ON student."groupId" = academic_group.id AND student.role = 'student'
      GROUP BY academic_group.id ORDER BY academic_group.name`),
    rows(`SELECT "groupId", "courseId", "teacherId" FROM "TeachingAssignments" ORDER BY "courseId"`),
  ]);
  res.json({ data: { groups, assignments } });
});

function groupName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 60) fail(400, 'Введите название группы длиной до 60 символов');
  return name;
}

async function ensureUniqueName(name, id, transaction) {
  const [duplicate] = await rows(`SELECT id FROM "AcademicGroups" WHERE lower(name) = lower(:name)
    AND id <> :id`, { name, id }, transaction);
  if (duplicate) fail(409, 'Группа с таким названием уже существует');
}

router.post('/groups', async (req, res) => {
  const name = groupName(req.body?.name);
  const group = await asAdmin(req.user, async (transaction) => {
    await ensureUniqueName(name, 0, transaction);
    const [created] = await rows('INSERT INTO "AcademicGroups" (name) VALUES (:name) RETURNING *', { name }, transaction);
    return created;
  });
  res.status(201).json({ data: group });
});

router.post('/groups/:groupId/roster/preview', async (req, res) => {
  const { groupId } = req.params;
  if (!validId(groupId)) fail(400, 'Выберите учебную группу');
  res.json({ data: await reviewRoster(groupId, rosterEntries(req.body?.emails)) });
});

router.post('/groups/:groupId/roster', async (req, res) => {
  const { groupId } = req.params;
  if (!validId(groupId)) fail(400, 'Выберите учебную группу');
  const entries = rosterEntries(req.body?.emails);
  res.json({ data: await asAdmin(req.user, (transaction) => addRoster(groupId, entries, transaction)) });
});

router.put('/groups/:groupId', async (req, res) => {
  const { groupId } = req.params;
  const { leaderId } = req.body ?? {};
  const name = groupName(req.body?.name);
  if (!validId(groupId) || (leaderId !== null && !validId(leaderId))) fail(400, 'Проверьте группу и старосту');
  const group = await asAdmin(req.user, async (transaction) => {
    await ensureUniqueName(name, groupId, transaction);
    if (leaderId !== null) {
      const [leader] = await rows(`SELECT id FROM "Users" WHERE id = :leaderId AND "groupId" = :groupId AND role = 'student'`,
        { leaderId, groupId }, transaction);
      if (!leader) fail(409, 'Староста должен учиться в этой группе');
    }
    const [updated] = await rows(`UPDATE "AcademicGroups" SET name = :name, "leaderId" = :leaderId
      WHERE id = :groupId RETURNING *`, { groupId, name, leaderId }, transaction);
    if (!updated) fail(404, 'Группа не найдена');
    return updated;
  });
  res.json({ data: group });
});

router.delete('/groups/:groupId', async (req, res) => {
  const { groupId } = req.params;
  if (!validId(groupId)) fail(400, 'Выберите учебную группу');
  try {
    await asAdmin(req.user, async (transaction) => {
      const [deleted] = await rows('DELETE FROM "AcademicGroups" WHERE id = :groupId RETURNING id', { groupId }, transaction);
      if (!deleted) fail(404, 'Группа не найдена');
      if (process.env.MONGO_URI) {
        if (!isMongoConnected()) fail(503, 'Не удалось проверить историю обсуждений. Повторите позже');
        if (await DiscussionMessage.exists({ groupId: Number(groupId) }).maxTimeMS(5000)) {
          fail(409, 'У группы есть история обсуждений');
        }
      }
    });
  } catch (error) {
    if (error instanceof ForeignKeyConstraintError) {
      fail(409, 'У группы есть студенты, назначения или учебная история');
    }
    throw error;
  }
  res.sendStatus(204);
});

// Один аккаунт студента без группы; пароль студент задаёт при первом входе.
router.post('/users', async (req, res) => {
  const [entry] = rosterEntries([`${req.body?.displayName || ''} ${req.body?.email || ''}`]);
  res.status(201).json({ data: await asAdmin(req.user, (transaction) => createPendingAccount(entry, transaction)) });
});

router.put('/users/:userId', async (req, res) => {
  const { userId } = req.params;
  const { role, groupId } = req.body ?? {};
  const requestedSubgroup = subgroupValue(req.body?.subgroup);
  if (!validId(userId) || !['student', 'teacher', 'admin'].includes(role) ||
      (groupId !== null && (role !== 'student' || !validId(groupId))) ||
      (requestedSubgroup !== null && (role !== 'student' || groupId === null))) fail(400, 'Проверьте роль и группу');
  const user = await asAdmin(req.user, async (transaction) => {
    if (Number(userId) === req.user.id && role !== 'admin') fail(409, 'Нельзя снять роль со своего аккаунта');
    const [current] = await rows('SELECT id, role, "groupId", subgroup FROM "Users" WHERE id = :userId', { userId }, transaction);
    if (!current) fail(404, 'Пользователь не найден');
    if (groupId !== null) {
      const [group] = await rows('SELECT id FROM "AcademicGroups" WHERE id = :groupId', { groupId }, transaction);
      if (!group) fail(404, 'Группа не найдена');
    }
    if (current.role === 'teacher' && role !== 'teacher') {
      const [assignment] = await rows('SELECT 1 FROM "TeachingAssignments" WHERE "teacherId" = :userId LIMIT 1', { userId }, transaction);
      if (assignment) fail(409, 'Сначала снимите назначения преподавателя');
    }
    if (role !== 'student' || current.groupId !== (groupId === null ? null : Number(groupId))) {
      await rows('UPDATE "AcademicGroups" SET "leaderId" = NULL WHERE "leaderId" = :userId', { userId }, transaction);
    }
    const subgroup = req.body?.subgroup === undefined && role === 'student' && Number(groupId) === current.groupId
      ? current.subgroup : requestedSubgroup;
    const [updated] = await rows(`UPDATE "Users" SET role = :role, "groupId" = :groupId, subgroup = :subgroup, "updatedAt" = now()
      WHERE id = :userId RETURNING id, email, role, "groupId", subgroup`, { userId, role, groupId, subgroup }, transaction);
    return updated;
  });
  if (user.role !== 'admin') req.app.locals.revokeLearningAccess(user.id);
  res.json({ data: user });
});

router.put('/groups/:groupId/assignments/:courseId', async (req, res) => {
  const { groupId, courseId } = req.params;
  const { teacherId } = req.body ?? {};
  if (!validId(groupId) || !validId(courseId) || (teacherId !== null && !validId(teacherId))) {
    fail(400, 'Проверьте группу, курс и преподавателя');
  }
  const fields = { groupId, courseId, teacherId };
  await asAdmin(req.user, async (transaction) => {
    const [target] = await rows(`SELECT course.id FROM "Courses" course CROSS JOIN "AcademicGroups" academic_group
      WHERE course.id = :courseId AND academic_group.id = :groupId`, fields, transaction);
    if (!target) fail(404, 'Курс или группа не найдены');
    if (teacherId === null) {
      await rows(`DELETE FROM "TeachingAssignments" WHERE "groupId" = :groupId AND "courseId" = :courseId`, fields, transaction);
      return;
    }
    const [teacher] = await rows(`SELECT id FROM "Users" WHERE id = :teacherId AND role = 'teacher'`, fields, transaction);
    if (!teacher) fail(409, 'Выберите пользователя с ролью преподавателя');
    const [conflict] = await rows(`
      SELECT other.title FROM "ClassMeetings" target
      JOIN "ClassMeetings" other ON other.id <> target.id
        AND other."startsAt" < target."startsAt" + make_interval(mins => target."durationMinutes")
        AND target."startsAt" < other."startsAt" + make_interval(mins => other."durationMinutes")
      JOIN "TeachingAssignments" assignment ON assignment."groupId" = other."groupId" AND assignment."courseId" = other."courseId"
      WHERE target."groupId" = :groupId AND target."courseId" = :courseId
        AND assignment."teacherId" = :teacherId AND target."cancelledAt" IS NULL AND other."cancelledAt" IS NULL
        AND target."startsAt" + make_interval(mins => target."durationMinutes") > now()
      LIMIT 1
    `, fields, transaction);
    if (conflict) fail(409, `У преподавателя уже есть занятие «${conflict.title}» в это время`);
    await rows(`INSERT INTO "TeachingAssignments" ("groupId", "courseId", "teacherId") VALUES (:groupId, :courseId, :teacherId)
      ON CONFLICT ("groupId", "courseId") DO UPDATE SET "teacherId" = EXCLUDED."teacherId"`, fields, transaction);
  });
  res.json({ data: { groupId: Number(groupId), courseId: Number(courseId), teacherId } });
});

module.exports = router;
