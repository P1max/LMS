const { readSession } = require('../features/accounts/sessions');

function attachLearningUpdates(io) {
  const updates = io.of('/learning-updates');
  updates.use(async (socket, next) => {
    try {
      const session = await readSession(socket.handshake.auth?.token);
      if (!session || session.user.role !== 'admin') return next(new Error('Admin role required'));
      socket.data.userId = session.user.id;
      socket.data.version = session.user.sessionVersion;
      socket.data.expiresAt = session.expiresAt;
      return next();
    } catch {
      return next(new Error('Invalid or expired token'));
    }
  });
  updates.on('connection', (socket) => {
    const timer = setTimeout(() => socket.disconnect(), Math.max(0, socket.data.expiresAt - Date.now()));
    socket.once('disconnect', () => clearTimeout(timer));
  });
  return updates;
}

module.exports = { attachLearningUpdates };
