const { randomBytes } = require('node:crypto');
const { Validator } = require('sequelize');
const { hashPassword } = require('../accounts/passwordHash');
const { fail, rows } = require('./store');

// Строка списка: «Фамилия Имя почта» или просто почта, как копируют из таблицы деканата.
function rosterEntry(value, index) {
  const line = typeof value === 'string' ? value.replace(/[\s,;]+/g, ' ').trim() : '';
  const email = (line.split(' ').find((part) => part.includes('@')) || '').toLowerCase();
  const name = line.split(' ').filter((part) => !part.includes('@')).join(' ').slice(0, 90);
  if (email.length > 254 || !Validator.isEmail(email)) fail(400, `Проверьте адрес в строке №${index + 1}`);
  return { email, name };
}

function rosterEntries(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 200) fail(400, 'Добавьте от 1 до 200 строк');
  const byEmail = new Map(input.map(rosterEntry).map((entry) => [entry.email, entry]));
  return [...byEmail.values()];
}

// Аккаунт без пароля: студент сам задаёт пароль при первом входе, подтвердив почту кодом.
async function createPendingAccount({ email, name, groupId = null }, transaction) {
  const passwordHash = await hashPassword(email, randomBytes(32).toString('hex'));
  const [created] = await rows(`INSERT INTO "Users" (email, "passwordHash", "displayName", role, "groupId", "createdAt", "updatedAt")
    VALUES (:email, :passwordHash, :name, 'student', :groupId, now(), now()) ON CONFLICT (email) DO NOTHING RETURNING id, email`,
  { email, passwordHash, name: name || null, groupId }, transaction);
  if (!created) fail(409, `Аккаунт ${email} уже существует`);
  return created;
}

async function reviewRoster(groupId, entries, transaction) {
  const [group] = await rows('SELECT id FROM "AcademicGroups" WHERE id = :groupId', { groupId }, transaction);
  if (!group) fail(404, 'Учебная группа не найдена');
  const accounts = await rows(`
    SELECT account.email, account.role, account."groupId", academic_group.name AS "groupName"
    FROM "Users" account LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = account."groupId"
    WHERE account.email IN (:emails)
  `, { emails: entries.map(({ email }) => email) }, transaction);
  const byEmail = new Map(accounts.map((account) => [account.email, account]));
  return entries.map(({ email, name }) => {
    const account = byEmail.get(email);
    if (!account) return { email, name, status: 'new' };
    if (account.role !== 'student') return { email, name, status: 'staff' };
    if (account.groupId === group.id) return { email, name, status: 'already' };
    if (account.groupId !== null) return { email, name, status: 'assigned', groupName: account.groupName };
    return { email, name, status: 'ready' };
  });
}

async function addRoster(groupId, entries, transaction) {
  const review = await reviewRoster(groupId, entries, transaction);
  if (review.some(({ status }) => !['ready', 'already', 'new'].includes(status))) {
    fail(409, 'Состав изменился. Проверьте список ещё раз');
  }
  const ready = review.filter(({ status }) => status === 'ready').map(({ email }) => email);
  const fresh = review.filter(({ status }) => status === 'new');
  if (ready.length) {
    const added = await rows(`
      UPDATE "Users" SET "groupId" = :groupId, "updatedAt" = now()
      WHERE email IN (:ready) AND role = 'student' AND "groupId" IS NULL RETURNING id
    `, { ready, groupId }, transaction);
    if (added.length !== ready.length) fail(409, 'Состав изменился. Проверьте список ещё раз');
  }
  for (const entry of fresh) await createPendingAccount({ ...entry, groupId }, transaction);
  return { added: ready.length, created: fresh.length };
}

module.exports = { rosterEntries, reviewRoster, addRoster, createPendingAccount };
