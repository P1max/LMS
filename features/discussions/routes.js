const express = require('express');
const { authenticate } = require('../../middleware/auth');
const { fail } = require('../academic/store');
const { isMongoConnected } = require('../../mongo/db');
const DiscussionMessage = require('../../mongo/models/discussionMessage');
const { discussionRooms, requireDiscussion, publicMessage } = require('./store');

const router = express.Router();
const PAGE_SIZE = 40;

router.use(authenticate);
router.get('/rooms', async (req, res) => {
  res.json({ data: await discussionRooms(req.user.id) });
});

router.get('/groups/:groupId/courses/:courseId/messages', async (req, res) => {
  const { groupId, courseId } = await requireDiscussion(req.user.id, req.params.groupId, req.params.courseId);
  const before = req.query.before;
  if (before !== undefined && (typeof before !== 'string' || !/^[a-f0-9]{24}$/i.test(before))) {
    fail(400, 'Некорректная страница истории');
  }
  if (!isMongoConnected()) fail(503, 'История обсуждения временно недоступна');
  const where = { groupId, courseId };
  if (before) where._id = { $lt: before };
  const documents = await DiscussionMessage.find(where).sort({ _id: -1 }).limit(PAGE_SIZE + 1).maxTimeMS(5000).lean();
  const messages = documents.slice(0, PAGE_SIZE).reverse().map(publicMessage);
  res.json({ data: { messages, before: documents.length > PAGE_SIZE ? messages[0].id : null } });
});

module.exports = router;
