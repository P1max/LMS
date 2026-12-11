// Запускается внутри контейнера backend из `npm run demo`: массово создаёт учётные записи и демо-переписку.
// users <json>    — [{ email, name, role, password }], уже существующие адреса пропускаются
// messages <json> — [{ from, to, text, minutesAgo }] по адресам почты
// discussions <json> — сообщения обсуждений групп, см. ниже
const { sequelize } = require('../../db/postgres/models');
const { hashPassword } = require('../../server/features/accounts/passwordHash');

async function users(list) {
  for (const { email, name, role, password } of list) {
    await sequelize.query(`INSERT INTO "Users" (email, "passwordHash", "displayName", role, "emailVerifiedAt", "createdAt", "updatedAt")
      VALUES (:email, :hash, :name, :role, now(), now(), now()) ON CONFLICT (email) DO NOTHING`,
    { replacements: { email, name, role, hash: await hashPassword(email, password) } });
  }
}

async function messages(list) {
  const { connectMongo } = require('../../db/mongo/db');
  const DirectMessage = require('../../db/mongo/models/directMessage');
  const { randomUUID } = require('node:crypto');
  await connectMongo();
  const [found] = await sequelize.query('SELECT id, email FROM "Users"');
  const ids = new Map(found.map(({ id, email }) => [email, id]));
  for (const { from, to, text, minutesAgo, read = true } of list) {
    const fromId = ids.get(from);
    const toId = ids.get(to);
    if (!fromId || !toId) throw new Error(`Нет пользователя ${from} или ${to}`);
    const at = new Date(Date.now() - minutesAgo * 60000);
    // Пишем напрямую в коллекцию, чтобы сохранить время сообщения в прошлом.
    await DirectMessage.collection.insertOne({
      conversation: fromId < toId ? `${fromId}:${toId}` : `${toId}:${fromId}`, fromId, toId, clientId: randomUUID(), text,
      readAt: read ? at : null, createdAt: at, updatedAt: at,
    });
  }
  await require('mongoose').disconnect();
}

// discussions <json> — [{ groupId, courseId, lessonId, from, text, minutesAgo }]: история обсуждений групп
async function discussions(list) {
  const { connectMongo } = require('../../db/mongo/db');
  const DiscussionMessage = require('../../db/mongo/models/discussionMessage');
  const { randomUUID } = require('node:crypto');
  await connectMongo();
  const [found] = await sequelize.query('SELECT id, email, role, "displayName" FROM "Users"');
  const people = new Map(found.map((person) => [person.email, person]));
  for (const { groupId, courseId, lessonId, from, text, minutesAgo } of list) {
    const person = people.get(from);
    if (!person) throw new Error(`Нет пользователя ${from}`);
    const at = new Date(Date.now() - minutesAgo * 60000);
    await DiscussionMessage.collection.insertOne({
      groupId, courseId, lessonId, authorId: person.id, author: person.displayName || person.email, authorRole: person.role,
      clientId: randomUUID(), text, createdAt: at, updatedAt: at,
    });
  }
  await require('mongoose').disconnect();
}

const [action, payload] = process.argv.slice(2);
const work = { users, messages, discussions }[action];
if (!work || !payload) {
  console.error('Использование: node scripts/demo/people.js users|messages <json>');
  process.exit(1);
}
work(JSON.parse(payload)).then(() => sequelize.close()).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
