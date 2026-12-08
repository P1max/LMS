const { User } = require('../../../db/postgres/models');
const { rows } = require('../academic/store');

const PUBLIC_USER_ATTRIBUTES = ['id', 'email', 'role', 'groupId', 'subgroup', 'createdAt', 'updatedAt'];

async function getProfile(req, res, next) {
  try {
    const [user] = await rows(`
      SELECT student.id, student.email, student.role, student."groupId", student.subgroup, student."createdAt", student."updatedAt",
        student."displayName", student."emailVerifiedAt", avatar.version AS "avatarVersion",
        academic_group.name AS "groupName", COALESCE(academic_group."leaderId" = student.id, false) AS "isGroupLeader"
      FROM "Users" student LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = student."groupId"
      LEFT JOIN "UserAvatars" avatar ON avatar."userId" = student.id
      WHERE student.id = :id
    `, { id: req.user.id });
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json({ data: user });
  } catch (error) {
    return next(error);
  }
}

async function getUsers(req, res, next) {
  try {
    const users = await User.findAll({
      attributes: PUBLIC_USER_ATTRIBUTES,
      order: [['id', 'ASC']],
    });

    return res.status(200).json({ count: users.length, data: users });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getProfile, getUsers };
