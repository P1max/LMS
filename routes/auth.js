const express = require('express');
const { requestRegistrationCode, register, login } = require('../controllers/authController');

const router = express.Router();

router.post('/registration-code', requestRegistrationCode);
router.post('/register', register);
router.post('/login', login);

module.exports = router;
