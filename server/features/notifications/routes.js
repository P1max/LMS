const express = require('express');
const { authenticate } = require('../../http/middleware/auth');
const { fail, rows, validId } = require('../academic/store');

const router = express.Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const [data] = await rows(`
    SELECT
      (SELECT count(*)::integer FROM "Notifications" WHERE "userId" = :userId AND "readAt" IS NULL) AS unread,
      COALESCE((
        SELECT json_agg(item ORDER BY item.id DESC) FROM (
          SELECT notice.id, notice.kind, notice."meetingId", notice."createdAt", notice."readAt",
            CASE WHEN notice.kind = 'journal' OR (meeting."groupId" = student."groupId"
                AND (meeting.subgroup IS NULL OR meeting.subgroup = student.subgroup)) THEN meeting.title END AS title
          FROM "Notifications" notice
          JOIN "Users" student ON student.id = notice."userId"
          LEFT JOIN "ClassMeetings" meeting ON meeting.id = notice."meetingId"
          WHERE notice."userId" = :userId ORDER BY notice.id DESC LIMIT 50
        ) item
      ), '[]'::json) AS items
  `, { userId: req.user.id });
  return res.json({ data });
});

router.put('/read', async (req, res) => {
  const { through } = req.body ?? {};
  if (!validId(through)) fail(400, 'Проверьте номер уведомления');
  await rows(`
    UPDATE "Notifications" SET "readAt" = now()
    WHERE "userId" = :userId AND "readAt" IS NULL AND id <= :through
  `, { userId: req.user.id, through });
  return res.json({ data: null });
});

module.exports = router;
