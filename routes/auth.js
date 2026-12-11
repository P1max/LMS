const express = require('express');
const { register, login } = require('../controllers/api/authController');

const { getSession, createSession, deleteSession } = require('../controllers/pages/sessionController');
const { isSameOrigin } = require('../middleware/sameOrigin');

const router = express.Router();

function requireSessionOrigin(req, res, next) {
  if (isSameOrigin(req)) return next();
  return res.status(403).json({ error: 'Request must originate from this site' });
}

router.get('/session', getSession);
router.post('/session', requireSessionOrigin, createSession);
router.delete('/session', requireSessionOrigin, deleteSession);

router.post('/register', register);
router.post('/login', login);

module.exports = router;
