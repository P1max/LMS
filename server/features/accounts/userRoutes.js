const express = require('express');
const { getProfile, getUsers } = require('./userController');
const { authenticate, isAdmin } = require('../../http/middleware/auth');

const { supportedTypes, updateProfile, readAvatar, updateAvatar, removeAvatar, avatarLimit } = require('./profile');

const { changePassword } = require('./passwords');

const router = express.Router();

router.get('/profile', authenticate, getProfile);
router.patch('/profile', authenticate, updateProfile);
router.put('/profile/password', authenticate, changePassword);
router.get('/profile/avatar', authenticate, readAvatar);
router.put('/profile/avatar', authenticate, avatarLimit, express.raw({ type: supportedTypes, limit: '4mb', inflate: false }), updateAvatar);
router.delete('/profile/avatar', authenticate, removeAvatar);
router.get('/admin/users', authenticate, isAdmin, getUsers);

module.exports = router;
