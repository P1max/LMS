const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { readFile, writeFile, mkdir, rename } = require('node:fs/promises');
const { parseEnv } = require('node:util');
const path = require('node:path');
const { seedDemo } = require('./seed');

const root = path.resolve(__dirname, '../..');
const state = path.join(root, 'tmp', 'coursework-demo');
const pointer = path.join(state, 'current');
const envName = 'compose.env';
const accessName = 'доступ.txt';
const origin = 'http://localhost:8090';
const mailbox = 'http://localhost:8035';

async function readOptional(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function compose(directory, ...args) {
  const project = path.basename(directory);
  const envFile = path.join(directory, envName);
  const config = parseEnv(await readFile(envFile, 'utf8'));
  const files = ['--file', 'docker-compose.yml'];
  if (config.HOSTED_DATABASE_URL) files.push('--file', 'docker-compose.hosted.yml');
  return new Promise((resolve, reject) => {
    const docker = spawn('docker', [
      'compose', '--project-name', project, '--env-file', envFile, ...files, ...args,
    ], { cwd: root, env: { ...process.env, ...config }, stdio: 'inherit' });
    docker.once('error', reject);
    docker.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Docker Compose ${args[0]} завершился с кодом ${code}`));
    });
  });
}

function showDemo(directory) {
  console.log(`\nСеместр: ${origin}\nMailpit: ${mailbox}`);
  console.log(`Учётные записи и ссылки: ${path.join(directory, accessName)}`);
  console.log(`Файлы Excel: ${directory}`);
}

async function startDemo(action) {
  const currentId = (await readOptional(pointer))?.trim();
  if (currentId && !/^lms-coursework-demo-[a-f0-9]{12}$/.test(currentId)) {
    throw new Error('Не удалось прочитать идентификатор локального стенда');
  }
  const current = currentId && path.join(state, currentId);
  if (action === 'stop') {
    if (current) await compose(current, 'stop');
    else console.log('Локальный стенд ещё не создан.');
    return;
  }

  if (action === 'hosted') return seedHosted();

  if (current && action === 'start' && await readOptional(path.join(current, accessName))) {
    await compose(current, 'up', '--build', '--wait', '--wait-timeout', '120');
    showDemo(current);
    return;
  }

  if (current) await compose(current, 'stop');
  await mkdir(state, { recursive: true, mode: 0o700 });
  const id = `lms-coursework-demo-${randomBytes(6).toString('hex')}`;
  const directory = path.join(state, id);
  await mkdir(directory, { mode: 0o700 });
  const config = {
    FRONTEND_PORT: '8090',
    BACKEND_PORT: '5090',
    MAILPIT_PORT: '8035',
    POSTGRES_USER: 'lms',
    POSTGRES_DB: 'lms_demo',
    POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
    JWT_SECRET: randomBytes(32).toString('hex'),
    LMS_ADMIN_EMAIL: 'admin@semester.test',
    LMS_ADMIN_PASSWORD: 'admin-semester', // локальный стенд на 127.0.0.1, пароль легко запомнить
    LMS_SCHEDULE_TIMEZONE: 'Europe/Minsk',
    REGISTRATION_DOMAINS: 'semester.test',
  };
  const env = Object.entries(config).map(([key, value]) => `${key}=${value}`).join('\n');
  await writeFile(path.join(directory, envName), env + '\n', { mode: 0o600 });
  try {
    await compose(directory, 'up', '--build', '--wait', '--wait-timeout', '120');
    console.log('Готовим учётные записи, расписание и файлы Excel…');
    const details = await seedDemo({
      directory, origin, mailbox, zone: config.LMS_SCHEDULE_TIMEZONE,
      adminLogin: { email: config.LMS_ADMIN_EMAIL, password: config.LMS_ADMIN_PASSWORD },
      backend: (...args) => compose(directory, 'exec', '-T', 'backend', 'node', 'scripts/demo/people.js', args[0], JSON.stringify(args[1])),
    });
    await writeFile(path.join(directory, accessName), details, { mode: 0o600 });
    const pending = path.join(directory, 'current.tmp');
    await writeFile(pending, id + '\n', { mode: 0o600 });
    await rename(pending, pointer);
  } catch (error) {
    try {
      await compose(directory, 'stop');
    } catch (failure) {
      console.error(`Не удалось остановить проект ${id}: ${failure.message}`);
    }
    throw error;
  }
  showDemo(directory);
}

// Однократно наполняет пустые облачные базы тем же демо, что и локальный стенд.
async function seedHosted() {
  const { HOSTED_DATABASE_URL, HOSTED_MONGO_URI, HOSTED_ADMIN_PASSWORD } = process.env;
  if (!HOSTED_DATABASE_URL || !HOSTED_MONGO_URI || !HOSTED_ADMIN_PASSWORD) {
    throw new Error('Задайте HOSTED_DATABASE_URL, HOSTED_MONGO_URI и HOSTED_ADMIN_PASSWORD');
  }
  if (await readOptional(pointer)) {
    const current = path.join(state, (await readOptional(pointer)).trim());
    await compose(current, 'stop');
  }
  const directory = path.join(state, `lms-coursework-hosted-${randomBytes(6).toString('hex')}`);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const config = {
    FRONTEND_PORT: '8090', BACKEND_PORT: '5090', MAILPIT_PORT: '8035',
    POSTGRES_PASSWORD: randomBytes(24).toString('hex'), JWT_SECRET: randomBytes(32).toString('hex'),
    LMS_ADMIN_EMAIL: 'admin@semester.test', LMS_ADMIN_PASSWORD: HOSTED_ADMIN_PASSWORD,
    LMS_SCHEDULE_TIMEZONE: 'Europe/Minsk', REGISTRATION_DOMAINS: 'semester.test',
    HOSTED_DATABASE_URL, HOSTED_MONGO_URI,
  };
  const env = Object.entries(config).map(([key, value]) => `${key}=${value}`).join('\n');
  await writeFile(path.join(directory, envName), env + '\n', { mode: 0o600 });
  try {
    await compose(directory, 'up', '--build', '--wait', '--wait-timeout', '180', 'backend', 'frontend', 'mailpit');
    const details = await seedDemo({
      directory, origin, mailbox, zone: config.LMS_SCHEDULE_TIMEZONE,
      adminLogin: { email: config.LMS_ADMIN_EMAIL, password: HOSTED_ADMIN_PASSWORD },
      backend: (...args) => compose(directory, 'exec', '-T', 'backend', 'node', 'scripts/demo/people.js', args[0], JSON.stringify(args[1])),
    });
    await writeFile(path.join(directory, accessName), details, { mode: 0o600 });
    console.log(`Облачные базы наполнены. Учётные записи: ${path.join(directory, accessName)}`);
  } finally {
    await compose(directory, 'down', '--volumes');
  }
}

const action = process.argv[2] ?? 'start';
if (!['start', 'fresh', 'stop', 'hosted'].includes(action) || process.argv.length > 3) {
  console.error('Использование: npm run demo [-- fresh | -- stop | -- hosted]');
  process.exitCode = 1;
} else {
  startDemo(action).catch((error) => {
    console.error(`Ошибка локального демо: ${error.message}`);
    process.exitCode = 1;
  });
}
