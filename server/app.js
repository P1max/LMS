const express = require('express');
const path = require('node:path');
const http = require('node:http');
const cors = require('cors');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./http/docs/openapi');
const { checkWriteOrigin, corsOptions } = require('./http/middleware/browserOrigin');
const authRoutes = require('./features/accounts/authRoutes');
const courseRoutes = require('./features/courses/routes');
const learningRoutes = require('./features/learning/routes');
const materialsRoutes = require('./features/materials/routes');
const journalRoutes = require('./features/journal/routes');
const discussionRoutes = require('./features/discussions/routes');
const academicRoutes = require('./features/academic/routes');
const { publishedCourses } = require('./features/learning/catalog');
const { requestLogger, requireRequestLog } = require('./http/middleware/requestLogger');
const notificationRoutes = require('./features/notifications/routes');
const { startScheduleMailWorker } = require('./features/notifications/scheduleMail');
const userRoutes = require('./features/accounts/userRoutes');
const mongoCourseRoutes = require('./features/mongoCourses/routes');
const { notFoundHandler, errorHandler } = require('./http/middleware/errorHandler');
const { sequelize } = require('../db/postgres/models');
const { connectMongo, isMongoConnected } = require('../db/mongo/db');
const DiscussionMessage = require('../db/mongo/models/discussionMessage');
const { attachChat } = require('./realtime/chat');
const { attachLearningUpdates } = require('./realtime/learning');

const { connectRedis, redisReady } = require('./features/accounts/redis');
const { validateTimeZone } = require('./features/journal/scheduleTime');
const { checkMailConfig } = require('./features/accounts/mail');

const app = express();
const server = http.createServer(app);
const io = attachChat(server);
const updates = attachLearningUpdates(io);
require('./realtime/direct').attachDirectMessages(io);
app.locals.notifyProgress = (courseId) => updates.emit('progress:changed', { courseId });
app.locals.revokeLearningAccess = (userId) => {
  for (const socket of updates.sockets.values()) {
    if (socket.data.userId === userId) socket.disconnect();
  }
};
app.locals.revokeSessions = (userId, currentVersion) => {
  for (const namespace of [io.of('/'), updates]) {
    for (const socket of namespace.sockets.values()) {
      if (socket.data.userId === userId && socket.data.version < currentVersion) socket.disconnect();
    }
  }
};
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS) || false);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'http', 'views'));
app.use(helmet({
  contentSecurityPolicy: { directives: { upgradeInsecureRequests: null, frameAncestors: ["'none'"] } },
  frameguard: { action: 'deny' },
  strictTransportSecurity: process.env.APP_ORIGIN?.startsWith('https://') ? undefined : false,
}));
app.use(requestLogger);
app.use(cors(corsOptions));
app.use(checkWriteOrigin);
app.use(express.json({ limit: '100kb', inflate: false }));

app.get('/docs/openapi.json', (_req, res) => res.json(openapi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(null, {
  customSiteTitle: 'Семестр · REST API',
  swaggerOptions: { url: './openapi.json', validatorUrl: null, persistAuthorization: false, docExpansion: 'list' },
}));

app.use('/auth', authRoutes);
app.use('/', userRoutes);
app.use('/people', require('./features/accounts/people'));
app.use('/mongo/courses', mongoCourseRoutes);

app.get('/health', async (req, res) => {
  try {
    await sequelize.authenticate();
    const mongoReady = !process.env.MONGO_URI || isMongoConnected();
    const redis = redisReady();
    const ready = mongoReady && redis !== false;
    return res.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'degraded',
      databases: {
        postgres: 'connected',
        redis: redis === null ? 'disabled' : redis ? 'connected' : 'disconnected',
        mongo: process.env.MONGO_URI ? (mongoReady ? 'connected' : 'disconnected') : 'disabled',
      },
    });
  } catch (_error) {
    return res.status(503).json({ status: 'degraded', error: 'PostgreSQL is unavailable' });
  }
});

app.get('/', (req, res) => {
  res.json({
    message: 'LMS Courses API is running',
    endpoints: '/courses',
  });
});

app.get('/catalog/print', requireRequestLog, async (_req, res) => {
  res.render('catalog', { courses: await publishedCourses() });
});

app.use('/courses', courseRoutes);
app.use('/learning', learningRoutes);
app.use('/materials', materialsRoutes);
app.use('/journal', journalRoutes);
app.use('/discussions', discussionRoutes);
app.use('/academic', academicRoutes);
app.use('/facilities', require('./features/facilities/routes'));
app.use('/notifications', notificationRoutes);
app.use('/messages', require('./features/messages/routes'));

app.use(notFoundHandler);
app.use(errorHandler);

async function startServer() {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is not configured');
    }

    checkMailConfig();
    validateTimeZone();
    connectRedis();
    await sequelize.authenticate();

    if (process.env.MONGO_URI) {
      await connectMongo();
      await DiscussionMessage.init();
    } else {
      console.warn('MONGO_URI is not configured; MongoDB routes are disabled.');
    }

    server.listen(PORT, () => {
      startScheduleMailWorker();
      console.log(`Server is running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Unable to connect to the database:', error.message);
    process.exit(1);
  }
}

module.exports = { app, startServer };
