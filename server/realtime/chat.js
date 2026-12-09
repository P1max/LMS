const { readSession } = require('../features/accounts/sessions');
const { Server } = require('socket.io');
const { corsOptions, isAllowedOrigin } = require('../http/middleware/browserOrigin');
const { User } = require('../../db/postgres/models');
const { academicWrite, fail } = require('../features/academic/store');
const { requireDiscussion, allowedRecipients, publicMessage, discussionLessons } = require('../features/discussions/store');
const DiscussionMessage = require('../../db/mongo/models/discussionMessage');
const { isMongoConnected } = require('../../db/mongo/db');

const MESSAGE_LIMIT = 1000;
const CLIENT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function roomName({ groupId, courseId }) {
  return `group:${groupId}:course:${courseId}`;
}

function attachChat(server) {
  const io = new Server(server, {
    cors: corsOptions,
    allowRequest: (req, callback) => callback(null, isAllowedOrigin(req.headers.origin)),
    maxHttpBufferSize: 8 * 1024,
  });

  io.use(async (socket, next) => {
    try {
      const { token, groupId, courseId } = socket.handshake.auth || {};
      const session = await readSession(token);
      if (!session) fail(401, 'Войдите в систему, чтобы открыть обсуждение');
      const { user, expiresAt } = session;
      socket.data.discussion = await requireDiscussion(user.id, groupId, courseId);
      socket.data.userId = user.id;
      socket.data.version = user.sessionVersion;
      socket.data.expiresAt = expiresAt;
      return next();
    } catch (error) {
      return next(new Error(error.status ? error.message : 'Не удалось открыть обсуждение'));
    }
  });

  io.on('connection', async (socket) => {
    const { discussion, userId, expiresAt, version } = socket.data;
    const room = roomName(discussion);
    const timer = setTimeout(() => socket.disconnect(), Math.max(0, expiresAt - Date.now()));
    socket.once('disconnect', () => clearTimeout(timer));
    await socket.join(room);

    socket.on('chat:send', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
      const { clientId, lessonId = null } = payload ?? {};
      if (lessonId !== null && (!Number.isInteger(lessonId) || lessonId < 1 || lessonId > 2147483647)) {
        return ack({ ok: false, error: 'Выберите занятие из программы группы' });
      }
      if (!text || text.length > MESSAGE_LIMIT || typeof clientId !== 'string' || !CLIENT_ID.test(clientId)) {
        return ack({ ok: false, error: `Введите сообщение длиной до ${MESSAGE_LIMIT} символов` });
      }
      const now = Date.now();
      if (now - (socket.data.lastSend || 0) < 450) {
        return ack({ ok: false, error: 'Подождите немного перед отправкой' });
      }
      socket.data.lastSend = now;

      try {
        const message = await academicWrite(userId, async (transaction, actor) => {
          if (!socket.connected || expiresAt <= Date.now() || actor.sessionVersion !== version) fail(401, 'Войдите в систему снова');
          const { groupId, courseId } = await requireDiscussion(userId, discussion.groupId, discussion.courseId, transaction);
          if (!isMongoConnected()) fail(503, 'Сообщения временно недоступны');
          const key = { groupId, courseId, authorId: userId, clientId };
          const existing = await DiscussionMessage.findOne(key).maxTimeMS(5000).lean();
          if (existing) {
            if (existing.text !== text || (existing.lessonId ?? null) !== lessonId) fail(409, 'Текст этого сообщения уже изменился. Отправьте его заново');
            return publicMessage(existing);
          }

          if (lessonId !== null) {
            if (actor.role !== 'student') fail(403, 'Вопросы по занятиям отправляют студенты');
            const lessons = await discussionLessons({ groupId, courseId }, transaction);
            if (!lessons.some(({ id }) => id === lessonId)) fail(400, 'Занятие не входит в опубликованную программу группы');
          }
          const author = await User.findByPk(userId, { attributes: ['email', 'displayName'], transaction });
          const saved = await DiscussionMessage.create({
            ...key, author: author.displayName || author.email.split('@')[0], authorRole: actor.role, lessonId, text,
          });
          const message = publicMessage(saved.toObject());

          // Check membership again before sending to sockets left open during a transfer.
          const recipients = await io.in(room).fetchSockets();
          if (recipients.length) {
            const current = await allowedRecipients(discussion, [...new Set(recipients.map((peer) => peer.data.userId))], transaction);
            const allowed = new Map(current.map(({ id, sessionVersion }) => [id, sessionVersion]));
            for (const peer of recipients) {
              if (allowed.get(peer.data.userId) === peer.data.version && peer.data.expiresAt > Date.now()) peer.emit('chat:message', message);
              else peer.disconnect();
            }
          }
          return message;
        });
        return ack({ ok: true, message });
      } catch (error) {
        if (!error.status) console.error('Discussion send:', error.message);
        return ack({ ok: false, error: error.status ? error.message : 'Не удалось подтвердить отправку. Попробуйте ещё раз' });
      }
    });
    socket.emit('chat:ready');
  });

  return io;
}

module.exports = { attachChat };
