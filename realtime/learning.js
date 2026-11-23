const jwt = require('jsonwebtoken');
const { User } = require('../models');

function attachLearningUpdates(io) {
  const updates = io.of('/learning-updates');
  updates.use(async (socket, next) => {
    try {
      const account = jwt.verify(socket.handshake.auth?.token, process.env.JWT_SECRET);
      const user = await User.findByPk(account.id, { attributes: ['id', 'role'] });
      if (user?.role !== 'admin') return next(new Error('Admin role required'));
      socket.data.userId = user.id;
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
