'use strict';

const express = require('express');
const { requirePageSession, requireAdminPage } = require('../middleware/auth');
const { requireSameOrigin } = require('../middleware/sameOrigin');
const { renderLogin, signIn, signOut } = require('../controllers/pages/sessionController');
const { renderUsers } = require('../controllers/userController');
const courseAdmin = require('../controllers/pages/courseAdminController');
const {
  renderHome,
  renderCourse,
  renderAddForm,
  addCourse,
} = require('../controllers/pages/pageController');

const router = express.Router();

router.get('/login', renderLogin);
router.post('/login', requireSameOrigin, signIn);
router.post('/logout', requireSameOrigin, signOut);
router.get('/', requirePageSession, renderHome);
router.get('/item/:id', requirePageSession, renderCourse);
router.get('/admin', requirePageSession, requireAdminPage, renderUsers);
router.get('/item/:id/edit', requirePageSession, requireAdminPage, courseAdmin.renderEdit);
router.post('/item/:id/edit', requirePageSession, requireAdminPage, requireSameOrigin, courseAdmin.saveEdit);
router.post('/item/:id/resolve', requirePageSession, requireAdminPage, requireSameOrigin, courseAdmin.resolveEdit);
router.get('/item/:id/delete', requirePageSession, requireAdminPage, courseAdmin.renderDelete);
router.post('/item/:id/delete', requirePageSession, requireAdminPage, requireSameOrigin, courseAdmin.deleteCourse);
router.get('/add', requirePageSession, renderAddForm);
router.post('/add', requirePageSession, requireSameOrigin, addCourse);

module.exports = router;
