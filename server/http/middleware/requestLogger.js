const fs = require('node:fs/promises');
const path = require('node:path');

const directory = path.resolve(__dirname, '../../..', 'logs');
const filename = path.join(directory, 'requests.log');
const maxBytes = 5 * 1024 * 1024;
const maxPending = 128;
let queue = Promise.resolve();
let pending = 0;
let warned = false;

async function append(record) {
  try {
    await fs.mkdir(directory, { recursive: true });
    const current = await fs.stat(filename).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (current?.size >= maxBytes) await fs.rename(filename, filename + '.1');
    await fs.appendFile(filename, record + '\n', { encoding: 'utf8', mode: 0o640 });
    warned = false;
  } catch (error) {
    if (!warned) console.error('Не удалось записать журнал запросов:', error.code || error.name);
    warned = true;
  }
}

function requestLogger(req, res, next) {
  const start = performance.now();
  res.once('finish', () => {
    if (req.path === '/health' || pending >= maxPending) return;
    const endpoint = typeof req.route?.path === 'string' ? req.baseUrl + req.route.path : null;
    const record = JSON.stringify({
      time: new Date().toISOString(), method: req.method, endpoint, status: res.statusCode,
      durationMs: Math.round(performance.now() - start),
    });
    pending++;
    queue = queue.then(async () => {
      try {
        await append(record);
      } finally {
        pending--;
      }
    });
  });
  next();
}

module.exports = requestLogger;
