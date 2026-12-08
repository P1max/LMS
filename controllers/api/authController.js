const { hashPassword } = require('../../services/auth/passwordService');
const { User } = require('../../db/models');
const { readCredentials, publicUser, verifyCredentials } = require('../../services/auth/accountService');
const { issueToken } = require('../../services/auth/sessionService');

async function register(req, res, next) {
  const { email, password } = readCredentials(req.body);

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const passwordHash = await hashPassword(email, password);
    const user = await User.create({ email, passwordHash, role: 'student' });

    return res.status(201).json({ data: publicUser(user) });
  } catch (error) {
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
