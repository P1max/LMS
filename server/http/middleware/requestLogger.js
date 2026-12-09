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
  await fs.mkdir(directory, { recursive: true });
  const current = await fs.stat(filename).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (current && !current.isFile()) throw Object.assign(new Error('Request log is not a file'), { code: 'EISDIR' });
  if (current?.size >= maxBytes) await fs.rename(filename, filename + '.1');
  await fs.appendFile(filename, JSON.stringify(record) + '\n', { encoding: 'utf8', mode: 0o640 });
}

function enqueue(record) {
  if (pending >= maxPending) return Promise.reject(Object.assign(new Error('Request log queue is full'), { code: 'LOG_QUEUE_FULL' }));
  pending++;
  const task = queue.then(() => append(record)).finally(() => { pending--; });
  queue = task.catch(() => {});
  return task;
}

function requestRecord(req) {
  return {
    time: new Date().toISOString(),
    method: req.method,
    endpoint: typeof req.route?.path === 'string' ? req.baseUrl + req.route.path : null,
  };
}

function requestLogger(req, res, next) {
  const start = performance.now();
  res.once('finish', () => {
    if (req.path === '/health') return;
    void enqueue({ ...requestRecord(req), status: res.statusCode, durationMs: Math.round(performance.now() - start) })
      .then(() => { warned = false; })
      .catch((error) => {
        if (!warned) console.error('Не удалось записать журнал запросов:', error.code || error.name);
        warned = true;
      });
  });
  next();
}

async function requireRequestLog(req, _res, next) {
  try {
    await enqueue({ ...requestRecord(req), phase: 'accepted' });
  } catch (cause) {
    return next(Object.assign(new Error('Журнал запросов недоступен', { cause }), { code: 'REQUEST_LOG_UNAVAILABLE', status: 500 }));
  }
  next();
}

module.exports = { requestLogger, requireRequestLog };
