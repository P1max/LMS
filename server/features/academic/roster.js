const { Validator } = require('sequelize');
const { fail, rows } = require('./store');

function rosterEmails(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 200) {
    fail(400, 'Добавьте от 1 до 200 адресов');
  }
  const normalized = input.map((value, index) => {
    const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (email.length > 254 || !Validator.isEmail(email)) fail(400, `Проверьте адрес №${index + 1}`);
    return email;
  });
  return [...new Set(normalized)];
}

async function reviewRoster(groupId, emails, transaction) {
  const [group] = await rows('SELECT id FROM "AcademicGroups" WHERE id = :groupId', { groupId }, transaction);
  if (!group) fail(404, 'Учебная группа не найдена');
  const accounts = await rows(`
    SELECT account.email, account.role, account."groupId", academic_group.name AS "groupName"
    FROM "Users" account LEFT JOIN "AcademicGroups" academic_group ON academic_group.id = account."groupId"
    WHERE account.email IN (:emails)
  `, { emails }, transaction);
  const byEmail = new Map(accounts.map((account) => [account.email, account]));
  return emails.map((email) => {
    const account = byEmail.get(email);
    if (!account) return { email, status: 'missing' };
    if (account.role !== 'student') return { email, status: 'staff' };
    if (account.groupId === group.id) return { email, status: 'already' };
    if (account.groupId !== null) return { email, status: 'assigned', groupName: account.groupName };
    return { email, status: 'ready' };
  });
}

async function addRoster(groupId, emails, transaction) {
  const review = await reviewRoster(groupId, emails, transaction);
  if (review.some(({ status }) => status !== 'ready' && status !== 'already')) {
    fail(409, 'Состав изменился. Проверьте список ещё раз');
  }
  const ready = review.filter(({ status }) => status === 'ready').map(({ email }) => email);
  if (!ready.length) return { added: 0 };
  const added = await rows(`
    UPDATE "Users" SET "groupId" = :groupId, "updatedAt" = now()
    WHERE email IN (:ready) AND role = 'student' AND "groupId" IS NULL RETURNING id
  `, { ready, groupId }, transaction);
  if (added.length !== ready.length) fail(409, 'Состав изменился. Проверьте список ещё раз');
  return { added: added.length };
}

module.exports = { rosterEmails, reviewRoster, addRoster };
