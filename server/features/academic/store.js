const { sequelize } = require('../../../db/postgres/models');

function validId(value) {
  return (typeof value === 'string' || typeof value === 'number') && /^\d{1,10}$/.test(value) &&
    Number(value) > 0 && Number(value) <= 2147483647;
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

async function rows(sql, replacements = {}, transaction) {
  const [result] = await sequelize.query(sql, { replacements, transaction });
  return result;
}

// Serialize academic writes so that scope changes and schedule checks cannot race.
async function academicWrite(userId, callback) {
  return sequelize.transaction(async (transaction) => {
    await rows('SELECT pg_advisory_xact_lock(482019)', {}, transaction);
    const [actor] = await rows('SELECT id, role, "groupId", "sessionVersion" FROM "Users" WHERE id = :userId', { userId }, transaction);
    if (!actor) fail(401, 'Войдите снова');
    return callback(transaction, actor);
  });
}

function asAdmin(user, work) {
  return academicWrite(user.id, (transaction, actor) => {
    if (actor.role !== 'admin') fail(403, 'Доступно администратору');
    if (actor.sessionVersion !== user.sessionVersion) fail(401, 'Войдите в систему снова');
    return work(transaction);
  });
}

module.exports = { validId, fail, rows, academicWrite, asAdmin };
