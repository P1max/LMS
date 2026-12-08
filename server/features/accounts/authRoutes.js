const express = require('express');
const { requestRegistrationCode, register, login } = require('./authController');

const { requestRecoveryCode, resetPassword } = require('./passwords');

const { acceptInvitation } = require('./teacherInvitations');

const router = express.Router();

router.post('/registration-code', requestRegistrationCode);
router.post('/register', register);
router.post('/recovery-code', requestRecoveryCode);
router.post('/password-reset', resetPassword);
router.post('/accept-teacher-invitation', acceptInvitation);
router.post('/login', login);

module.exports = router;
