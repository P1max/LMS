const { createHash, randomBytes } = require('node:crypto');
const { hashPassword } = require('./passwordHash');
const { sequelize, User } = require('../../../db/postgres/models');
const { asAdmin, fail, rows, validId } = require('../academic/store');
const { validatedEmail } = require('./emailCodes');
const { requireMail, sendMail } = require('../../services/mail');
const { newPassword } = require('./passwords');
const { limit, redisReady } = require('../../services/redis');

const secretHash = (secret) => createHash('sha256').update(secret).digest('hex');

function inviteLink(secret) {
  const url = new URL('/accept-invitation', process.env.APP_ORIGIN || process.env.INVITATION_ORIGIN || 'http://localhost:5173');
  url.hash = secret;
  return url.href;
}

async function listInvitations(req, res) {
  const { before } = req.query;
  if (before !== undefined && !validId(before)) fail(400, 'Некорректная страница приглашений');
  const data = await rows(`
    SELECT invitation.id, invitation.email, invitation."createdAt", invitation."expiresAt",
      actor.email AS "invitedByEmail",
      CASE WHEN invitation."redeemedAt" IS NOT NULL THEN 'accepted'
        WHEN invitation."revokedAt" IS NOT NULL THEN 'revoked'
        WHEN invitation."expiresAt" <= now() THEN 'expired'
        ELSE 'pending' END AS status
    FROM "TeacherInvitations" invitation JOIN "Users" actor ON actor.id = invitation."invitedBy"
    WHERE (:before IS NULL OR invitation.id < :before)
    ORDER BY invitation.id DESC LIMIT 26
  `, { before: before ? Number(before) : null });
  const items = data.slice(0, 25);
  res.set('Cache-Control', 'private, no-store').json({ data: { items, before: data.length > 25 ? items.at(-1).id : null } });
}

async function sendInvitation(req, res) {
  const email = validatedEmail(req.body?.email);
  requireMail();
  const secret = randomBytes(32).toString('base64url');
  const link = inviteLink(secret);
  if (redisReady() !== null) await limit(`lms:teacher-invite:${req.user.id}`, 60, 3600);

  const invitation = await asAdmin(req.user, async (transaction) => {
    if (await User.findOne({ where: { email }, attributes: ['id'], transaction })) {
      fail(409, 'Аккаунт с этой почтой уже есть. Назначьте роль в списке пользователей');
    }
    await rows(`UPDATE "TeacherInvitations" SET "revokedAt" = now()
      WHERE email = :email AND "redeemedAt" IS NULL AND "revokedAt" IS NULL`, { email }, transaction);
    const [created] = await rows(`INSERT INTO "TeacherInvitations" (email, "secretHash", "invitedBy", "expiresAt")
      VALUES (:email, :hash, :actorId, now() + interval '48 hours') RETURNING id`,
    { email, hash: secretHash(secret), actorId: req.user.id }, transaction);
    return created;
  });

  try {
    await sendMail(email, 'Приглашение преподавателя в Семестр',
      `Вас пригласили в Семестр в роли преподавателя. Откройте ссылку и задайте пароль.\n\n${link}\n\nСсылка одноразовая и действует 48 часов.`);
  } catch (error) {
    await rows(`UPDATE "TeacherInvitations" SET "revokedAt" = now()
      WHERE id = :id AND "redeemedAt" IS NULL AND "revokedAt" IS NULL`, { id: invitation.id });
    console.error('Ошибка отправки приглашения:', error.code || error.name);
    fail(503, 'Не удалось отправить приглашение. Повторите позже');
  }

  res.status(201).json({ data: invitation });
}

async function revokeInvitation(req, res) {
  if (!validId(req.params.invitationId)) fail(400, 'Некорректный номер приглашения');
  await asAdmin(req.user, async (transaction) => {
    const [revoked] = await rows(`UPDATE "TeacherInvitations" SET "revokedAt" = now()
      WHERE id = :id AND "redeemedAt" IS NULL AND "revokedAt" IS NULL AND "expiresAt" > now() RETURNING id`,
    { id: req.params.invitationId }, transaction);
    if (!revoked) fail(409, 'Приглашение уже недоступно для отзыва');
  });
  res.json({ data: null });
}

const activeInvite = `
  SELECT id, email FROM "TeacherInvitations" WHERE "secretHash" = :hash
    AND "redeemedAt" IS NULL AND "revokedAt" IS NULL AND "expiresAt" > now()
`;

async function acceptInvitation(req, res) {
  const { secret, password } = req.body ?? {};
  if (typeof secret !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(secret)) fail(400, 'Ссылка приглашения недействительна');
  const validPassword = newPassword(password);
  const fields = { hash: secretHash(secret) };
  const [active] = await rows(activeInvite, fields);
  if (!active) fail(410, 'Приглашение уже использовано, отозвано или истекло');
  const passwordHash = await hashPassword(active.email, validPassword);

  const email = await sequelize.transaction(async (transaction) => {
    const [invitation] = await rows(activeInvite + ' FOR UPDATE', fields, transaction);
    if (!invitation) fail(410, 'Приглашение уже использовано, отозвано или истекло');
    if (await User.findOne({ where: { email: invitation.email }, attributes: ['id'], transaction })) {
      fail(409, 'На эту почту уже есть аккаунт. Попросите администратора изменить роль');
    }
    await User.create({ email: invitation.email, passwordHash, role: 'teacher', emailVerifiedAt: new Date() }, { transaction });
    await rows('UPDATE "TeacherInvitations" SET "redeemedAt" = now() WHERE id = :id', { id: invitation.id }, transaction);
    return invitation.email;
  });
  res.status(201).json({ data: { email } });
}

module.exports = { listInvitations, sendInvitation, revokeInvitation, acceptInvitation };
