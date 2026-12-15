const { ValidationError } = require('sequelize');
const { hashPassword } = require('../../services/auth/passwordService');
const { User } = require('../../db/models');
const { readCredentials, publicUser, verifyCredentials } = require('../../services/auth/accountService');
const { beginSession, issueToken } = require('../../services/auth/sessionService');
const { isSameOrigin } = require('../../middleware/sameOrigin');

const registrationError = 'Не удалось зарегистрироваться. Проверьте введённые данные';

async function register(req, res, next) {
  const { email, password } = readCredentials(req.body);

  if (!password) return res.status(400).json({ error: 'Введите пароль' });
  if (!email || email.length > 254 || password.length > 72) {
    return res.status(400).json({ error: registrationError });
  }
  if (password !== req.body?.passwordConfirmation) {
    return res.status(400).json({ error: 'Пароли не совпадают' });
  }

  try {
    const passwordHash = await hashPassword(email, password);
    const user = publicUser(await User.create({ email, passwordHash, role: 'student' }));
    if (isSameOrigin(req)) beginSession(req, res, user);
    return res.status(201).set('Cache-Control', 'no-store').json({ data: user });
  } catch (error) {
    if (error instanceof ValidationError) {
      return res.status(400).json({ error: registrationError });
    }
    return next(error);
  }
}

async function login(req, res, next) {
  const { email, password } = readCredentials(req.body);

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const user = await verifyCredentials({ email, password });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    return res.status(200).set('Cache-Control', 'no-store').json({
      token: issueToken(user), expiresIn: '1h', user,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { register, login };
