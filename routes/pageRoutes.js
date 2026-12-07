'use strict';

const express = require('express');
const { requirePageSession, requireAdminPage } = require('../middleware/auth');
const { requireSameOrigin } = require('../middleware/sameOrigin');
const { renderLogin, signIn, signOut } = require('../controllers/sessionController');
const { renderUsers } = require('../controllers/userController');
const {
  renderHome,
  renderCourse,
  renderAddForm,
  addCourse,
} = require('../controllers/pageController');

const router = express.Router();

router.get('/login', renderLogin);
router.post('/login', requireSameOrigin, signIn);
router.post('/logout', requireSameOrigin, signOut);
router.get('/', requirePageSession, renderHome);
router.get('/item/:id', requirePageSession, renderCourse);
router.get('/admin', requirePageSession, requireAdminPage, renderUsers);
router.get('/add', requirePageSession, renderAddForm);
router.post('/add', requirePageSession, requireSameOrigin, addCourse);

module.exports = router;
