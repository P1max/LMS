const jwt = require('jsonwebtoken');

function attachLearningUpdates(io) {
  const updates = io.of('/learning-updates');
  updates.use((socket, next) => {
    try {
      const account = jwt.verify(socket.handshake.auth?.token, process.env.JWT_SECRET);
      if (account.role !== 'admin') return next(new Error('Admin role required'));
      socket.data.expiresAt = account.exp * 1000;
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
