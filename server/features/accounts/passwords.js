const { hashPassword, verifyPassword } = require('./passwordHash');
const { User } = require('../../../db/postgres/models');
const { academicWrite, fail } = require('../academic/store');
const { validatedEmail, sendEmailCode, confirmEmailCode, limitLogin, codeSeconds, resendSeconds } = require('./emailCodes');
const { redisReady } = require('../../services/redis');

function newPassword(value) {
  if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
    fail(400, 'Пароль должен содержать минимум 8 символов и занимать не более 72 байт');
  }
  return value;
}

async function replacePassword(req, user, password) {
  const passwordHash = await hashPassword(user.email, password);
  const version = user.sessionVersion + 1;
  const updated = await academicWrite(user.id, async (transaction, actor) => {
    if (actor.sessionVersion !== user.sessionVersion) fail(409, 'Пароль уже был изменён. Войдите снова или запросите новый код');
    const [count] = await User.update({ passwordHash, sessionVersion: version }, {
      where: { id: user.id, sessionVersion: user.sessionVersion }, transaction,
    });
    return count;
  });
  if (updated !== 1) fail(409, 'Пароль уже был изменён. Войдите снова или запросите новый код');
  req.app.locals.revokeSessions(user.id, version);
}

async function requestRecoveryCode(req, res) {
  await sendEmailCode('recovery', validatedEmail(req.body?.email), req.ip);
  res.status(202).json({ data: { expiresIn: codeSeconds, resendAfter: resendSeconds } });
}

async function resetPassword(req, res) {
  const email = validatedEmail(req.body?.email);
  const password = newPassword(req.body?.password);
  const user = await User.findOne({ where: { email }, attributes: ['id', 'email', 'sessionVersion', 'emailVerifiedAt'] });
  await confirmEmailCode('recovery', email, req.body?.code, req.ip, user?.sessionVersion ?? 0);
  if (!user?.emailVerifiedAt) fail(400, 'Код неверен или истёк. При необходимости запросите новый');
  await replacePassword(req, user, password);
  res.json({ data: null });
}

async function changePassword(req, res) {
  const { currentPassword } = req.body ?? {};
  const password = newPassword(req.body?.password);
  if (typeof currentPassword !== 'string' || !currentPassword || Buffer.byteLength(currentPassword) > 72) {
    fail(400, 'Введите текущий пароль');
  }
  if (redisReady() !== null) await limitLogin(req.user.email, req.ip);
  const user = await User.findByPk(req.user.id, { attributes: ['id', 'email', 'sessionVersion', 'passwordHash'] });
  if (!user || user.sessionVersion !== req.user.sessionVersion || !(await verifyPassword(user.email, currentPassword, user.passwordHash))) {
    fail(400, 'Текущий пароль неверен. Если вы меняли пароль, войдите снова');
  }
  if (currentPassword === password) fail(400, 'Введите пароль, отличный от текущего');
  await replacePassword(req, user, password);
  res.json({ data: null });
}

module.exports = { newPassword, requestRecoveryCode, resetPassword, changePassword };
