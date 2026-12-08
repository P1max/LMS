const { createClient } = require('redis');
const { fail } = require('../academic/store');

const url = process.env.REDIS_URL;
const client = url ? createClient({
  url, disableOfflineQueue: true, commandsQueueMaxLength: 500,
  socket: { connectTimeout: 3000 },
}) : null;

let warning = false;
client?.on('error', () => {
  if (!warning) console.error('Не удалось подключиться к Redis');
  warning = true;
});
client?.on('ready', () => { warning = false; });

function connectRedis() {
  if (process.env.NODE_ENV === 'production' && !client) throw new Error('Set REDIS_URL');
  if (client) client.connect().catch(() => console.error('Не удалось запустить клиент Redis'));
}

function redisReady() {
  return client ? client.isReady : null;
}

async function redisCommand(run) {
  if (!client?.isReady) fail(503, 'Сервис учётных записей временно недоступен. Попробуйте позже');
  try {
    return await run(client.withCommandOptions({ abortSignal: AbortSignal.timeout(2500) }));
  } catch (error) {
    console.error('Ошибка команды Redis:', error.name);
    fail(503, 'Сервис учётных записей временно недоступен. Попробуйте позже');
  }
}

const rateScript = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return current
`;

async function limit(key, max, seconds) {
  const attempts = await redisCommand((redis) => redis.eval(rateScript, { keys: [key], arguments: [String(seconds)] }));
  if (attempts > max) fail(429, 'Слишком много попыток. Попробуйте позже');
}

module.exports = { connectRedis, redisReady, redisCommand, limit };
