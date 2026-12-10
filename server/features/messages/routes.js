const express = require('express');
const mongoose = require('mongoose');
const { authenticate } = require('../../http/middleware/auth');
const { fail } = require('../academic/store');
const DirectMessage = require('../../../db/mongo/models/directMessage');
const { isMongoConnected } = require('../../../db/mongo/db');
const { conversationKey, contacts, requireContact, publicDirect } = require('./store');

const router = express.Router();
router.use(authenticate, (_req, _res, next) => {
  if (!isMongoConnected()) fail(503, 'Сообщения временно недоступны');
  next();
});

router.get('/contacts', async (req, res) => {
  const me = req.user.id;
  const [people, summary] = await Promise.all([
    contacts(me),
    DirectMessage.aggregate([
      { $match: { $or: [{ fromId: me }, { toId: me }] } },
      { $sort: { _id: -1 } },
      { $group: {
        _id: { $cond: [{ $eq: ['$fromId', me] }, '$toId', '$fromId'] },
        last: { $first: '$$ROOT' },
        unread: { $sum: { $cond: [{ $and: [{ $eq: ['$toId', me] }, { $eq: ['$readAt', null] }] }, 1, 0] } },
      } },
    ]).option({ maxTimeMS: 5000 }),
  ]);
  const byPerson = new Map(summary.map((item) => [item._id, item]));
  const data = people.map((person) => {
    const item = byPerson.get(person.id);
    return { ...person, unread: item?.unread ?? 0, last: item ? publicDirect(item.last) : null };
  }).sort((a, b) => (b.last ? Date.parse(b.last.createdAt) : 0) - (a.last ? Date.parse(a.last.createdAt) : 0));
  res.set('Cache-Control', 'private, no-store').json({ data });
});

router.get('/unread', async (req, res) => {
  const count = await DirectMessage.countDocuments({ toId: req.user.id, readAt: null }).maxTimeMS(5000);
  res.set('Cache-Control', 'private, no-store').json({ data: { count } });
});

router.get('/with/:userId', async (req, res) => {
  const contact = await requireContact(req.user.id, req.params.userId);
  const { before } = req.query;
  if (before !== undefined && !mongoose.isValidObjectId(before)) fail(400, 'Некорректная позиция истории');
  const filter = { conversation: conversationKey(req.user.id, contact.id), ...(before ? { _id: { $lt: before } } : {}) };
  const found = await DirectMessage.find(filter).sort({ _id: -1 }).limit(41).maxTimeMS(5000).lean();
  await DirectMessage.updateMany({ fromId: contact.id, toId: req.user.id, readAt: null }, { readAt: new Date() });
  res.set('Cache-Control', 'private, no-store').json({ data: {
    contact, messages: found.slice(0, 40).reverse().map(publicDirect), hasMore: found.length > 40,
  } });
});

router.post('/with/:userId/read', async (req, res) => {
  const contact = await requireContact(req.user.id, req.params.userId);
  await DirectMessage.updateMany({ fromId: contact.id, toId: req.user.id, readAt: null }, { readAt: new Date() });
  res.json({ data: null });
});

module.exports = router;
