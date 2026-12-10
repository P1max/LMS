const { createHmac, randomInt } = require('node:crypto');
const { Validator } = require('sequelize');
const { User } = require('../../../db/postgres/models');
const { fail } = require('../academic/store');
const { limit, redisCommand } = require('../../services/redis');

const { requireMail, sendMail } = require('../../services/mail');

const codeSeconds = 600;
const resendSeconds = 60;
const purposes = {
  registration: { subject: 'Код регистрации в Семестре' },
  recovery: { subject: 'Код восстановления доступа к Семестру' },
};
const domains = new Set((process.env.REGISTRATION_DOMAINS || '').toLowerCase().split(',').map((domain) => domain.trim()).filter(Boolean));
function normalizedEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validatedEmail(value) {
  const email = normalizedEmail(value);
  if (email.length > 254 || !Validator.isEmail(email)) fail(400, 'Укажите действительный адрес электронной почты');
  return email;
}

function registrationEmail(value) {
  const email = validatedEmail(value);
  if (domains.size && !domains.has(email.split('@').at(-1))) {
    fail(400, 'Для регистрации используйте почту своего учебного заведения');
  }
  return email;
}

function digest(scope, value) {
  return createHmac('sha256', process.env.JWT_SECRET).update(scope + '\0' + value).digest('hex');
}

const challengeKey = (purpose, email) => `lms:${purpose}:code:${digest(purpose + '-email', email)}`;
function codeDigest(purpose, email, code, version) {
  const identity = purpose === 'recovery' ? email + '\0' + version : email;
  return digest(purpose + '-code', identity + '\0' + code);
}

const storeCode = `
redis.call('HSET', KEYS[1], 'code', ARGV[1], 'attempts', 0)
return redis.call('EXPIRE', KEYS[1], ARGV[2])
`;

const consumeCode = `
local code = redis.call('HGET', KEYS[1], 'code')
if not code then return 0 end
if code == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return 1
end
if redis.call('HINCRBY', KEYS[1], 'attempts', 1) >= 5 then redis.call('DEL', KEYS[1]) end
return 0
`;

const revokeCode = `
if redis.call('HGET', KEYS[1], 'code') == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`;

async function sendEmailCode(purpose, email, ip) {
  requireMail();
  await limit(`lms:${purpose}:ip:${digest('ip', ip)}`, 20, 900);
  const reserved = await redisCommand((redis) => redis.set(
    `lms:${purpose}:resend:${digest(purpose + '-email', email)}`, '1', { NX: true, EX: resendSeconds },
  ));
  if (!reserved) fail(429, 'Новый код можно запросить через минуту');
  await limit(`lms:${purpose}:mail:${digest(purpose + '-email', email)}`, 6, 3600);
  const user = await User.findOne({ where: { email }, attributes: ['emailVerifiedAt', 'sessionVersion'] });
  if (purpose === 'registration' ? !!user : !user?.emailVerifiedAt) return;

  const code = String(randomInt(100000, 1000000));
  const hash = codeDigest(purpose, email, code, user?.sessionVersion ?? 0);
  const key = challengeKey(purpose, email);
  await redisCommand((redis) => redis.eval(storeCode, { keys: [key], arguments: [hash, String(codeSeconds)] }));
  try {
    await sendMail(email, purposes[purpose].subject,
      `Код подтверждения: ${code}\nКод действует 10 минут. Если вы не запрашивали код, проигнорируйте письмо.`);
  } catch (error) {
    console.error('Ошибка отправки кода:', error.code || error.name);
    await redisCommand((redis) => redis.eval(revokeCode, { keys: [key], arguments: [hash] }));
    fail(503, 'Письмо не удалось отправить. Попробуйте позже');
  }
}

async function confirmEmailCode(purpose, email, code, ip, version = 0) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) fail(400, 'Введите шестизначный код из письма');
  await limit(`lms:${purpose}:confirm:${digest('ip', ip)}`, 60, 900);
  const accepted = await redisCommand((redis) => redis.eval(consumeCode, {
    keys: [challengeKey(purpose, email)], arguments: [codeDigest(purpose, email, code, version)],
  }));
  if (!accepted) fail(400, 'Код неверен или истёк. При необходимости запросите новый');
}

async function limitLogin(email, ip) {
  await limit(`lms:login:ip:${digest('ip', ip)}`, 150, 900);
  await limit(`lms:login:account:${digest('login', ip + '\0' + email)}`, 15, 900);
}

module.exports = { normalizedEmail, validatedEmail, registrationEmail, sendEmailCode, confirmEmailCode, limitLogin, codeSeconds, resendSeconds };
