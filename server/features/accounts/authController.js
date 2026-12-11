const { hashPassword, verifyPassword, hasCurrentHash } = require('./passwordHash');
const jwt = require('jsonwebtoken');
const { User } = require('../../../db/postgres/models');
const { redisReady } = require('../../services/redis');
const { normalizedEmail, validatedEmail, sendEmailCode, confirmEmailCode, limitLogin, codeSeconds, resendSeconds } = require('./emailCodes');

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    groupId: user.groupId,
    subgroup: user.subgroup,
  };
}

async function requestRegistrationCode(req, res) {
  await sendEmailCode('registration', validatedEmail(req.body?.email), req.ip);
  res.status(202).json({ data: { expiresIn: codeSeconds, resendAfter: resendSeconds } });
}

// Первый вход: студент подтверждает почту кодом и задаёт пароль для аккаунта, который создал деканат.
async function register(req, res, next) {
  const email = validatedEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: 'Укажите электронную почту и пароль от 8 символов (не более 72 байт)' });
  }

  try {
    await confirmEmailCode('registration', email, req.body?.code, req.ip);
    const user = await User.findOne({ where: { email } });
    if (!user || user.emailVerifiedAt) {
      return res.status(409).json({ error: 'Аккаунт уже активирован. Войдите с паролем или восстановите доступ' });
    }
    const passwordHash = await hashPassword(email, password);
    const [updated] = await User.update({ passwordHash, emailVerifiedAt: new Date() }, { where: { id: user.id, emailVerifiedAt: null } });
    if (!updated) return res.status(409).json({ error: 'Аккаунт уже активирован. Войдите с паролем' });

    return res.status(201).json({ data: publicUser(user) });
  } catch (error) {
    return next(error);
  }
}

async function login(req, res, next) {
  const email = normalizedEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || email.length > 254 || !password || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    if (redisReady() !== null) await limitLogin(email, req.ip);
    const user = await User.findOne({ where: { email } });
    const passwordMatches = user && (await verifyPassword(user.email, password, user.passwordHash));

    if (!passwordMatches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (!hasCurrentHash(user.passwordHash)) {
      const [updated] = await User.update({ passwordHash: await hashPassword(user.email, password) }, {
        where: { id: user.id, passwordHash: user.passwordHash },
      });
      // A simultaneous reset must not be overwritten by a legacy-hash upgrade.
      if (!updated) {
        await user.reload();
        if (!(await verifyPassword(user.email, password, user.passwordHash))) {
          return res.status(401).json({ error: 'Invalid email or password' });
        }
      }
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, version: user.sessionVersion },
      process.env.JWT_SECRET,
      { expiresIn: '1h' },
    );

    return res.status(200).json({ token, expiresIn: '1h', user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
}

module.exports = { requestRegistrationCode, register, login };
