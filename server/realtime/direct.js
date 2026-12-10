const { readSession } = require('../features/accounts/sessions');
const { academicWrite, fail } = require('../features/academic/store');
const { conversationKey, requireContact, publicDirect } = require('../features/messages/store');
const DirectMessage = require('../../db/mongo/models/directMessage');
const { isMongoConnected } = require('../../db/mongo/db');

const MESSAGE_LIMIT = 1000;
const CLIENT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

// Пространство имён /direct: у каждого пользователя своя комната user:<id>, сообщение уходит в две комнаты.
function attachDirectMessages(io) {
  const direct = io.of('/direct');
  direct.use(async (socket, next) => {
    try {
      const session = await readSession(socket.handshake.auth?.token);
      if (!session) return next(new Error('Войдите в систему снова'));
      socket.data.userId = session.user.id;
      socket.data.version = session.user.sessionVersion;
      socket.data.expiresAt = session.expiresAt;
      return next();
    } catch {
      return next(new Error('Не удалось подключиться к сообщениям'));
    }
  });

  direct.on('connection', async (socket) => {
    const { userId, version, expiresAt } = socket.data;
    const timer = setTimeout(() => socket.disconnect(), Math.max(0, expiresAt - Date.now()));
    socket.once('disconnect', () => clearTimeout(timer));
    await socket.join(`user:${userId}`);

    socket.on('dm:typing', (payload) => {
      if (Number.isInteger(payload?.to)) direct.to(`user:${payload.to}`).emit('dm:typing', { from: userId });
    });

    socket.on('dm:send', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      const text = typeof payload?.text === 'string' ? payload.text.trim() : '';
      const { clientId, to } = payload ?? {};
      if (!text || text.length > MESSAGE_LIMIT || typeof clientId !== 'string' || !CLIENT_ID.test(clientId)) {
        return ack({ ok: false, error: `Введите сообщение длиной до ${MESSAGE_LIMIT} символов` });
      }
      const now = Date.now();
      if (now - (socket.data.lastSend || 0) < 300) return ack({ ok: false, error: 'Подождите немного перед отправкой' });
      socket.data.lastSend = now;
      try {
        const message = await academicWrite(userId, async (transaction, actor) => {
          if (expiresAt <= Date.now() || actor.sessionVersion !== version) fail(401, 'Войдите в систему снова');
          if (!isMongoConnected()) fail(503, 'Сообщения временно недоступны');
          const contact = await requireContact(userId, to, transaction);
          const existing = await DirectMessage.findOne({ fromId: userId, clientId }).maxTimeMS(5000).lean();
          if (existing) return publicDirect(existing);
          const saved = await DirectMessage.create({
            conversation: conversationKey(userId, contact.id), fromId: userId, toId: contact.id, clientId, text,
          });
          return publicDirect(saved.toObject());
        });
        direct.to(`user:${message.toId}`).to(`user:${userId}`).emit('dm:message', message);
        return ack({ ok: true, message });
      } catch (error) {
        if (!error.status) console.error('Direct send:', error.message);
        return ack({ ok: false, error: error.status ? error.message : 'Не удалось отправить. Попробуйте ещё раз' });
      }
    });
  });
  return direct;
}

module.exports = { attachDirectMessages };
