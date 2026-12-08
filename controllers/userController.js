const { User } = require('../db/models');

const PUBLIC_USER_ATTRIBUTES = ['id', 'email', 'role', 'createdAt', 'updatedAt'];

async function getProfile(req, res, next) {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: PUBLIC_USER_ATTRIBUTES,
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(200).json({ data: user });
  } catch (error) {
    return next(error);
  }
}

function listUsers() {
  return User.findAll({
    attributes: PUBLIC_USER_ATTRIBUTES,
    order: [['id', 'ASC']],
  });
}

async function getUsers(_req, res) {
  const users = await listUsers();
  return res.status(200).json({ count: users.length, data: users });
}

const userDateFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
});

async function renderUsers(req, res) {
  const users = await listUsers();
  return res.render('users', {
    title: 'Пользователи',
    user: req.user,
    users,
    formatDate: (date) => userDateFormat.format(date),
  });
}

module.exports = { getProfile, getUsers, renderUsers };
