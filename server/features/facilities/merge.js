const { createHmac } = require('node:crypto');
const express = require('express');
const { asAdmin, rows, validId, fail } = require('../academic/store');
const { roomCatalog, meetingEnd } = require('./store');

const router = express.Router();

function roomIds(req) {
  const { roomId } = req.params;
  const { targetId } = req.body ?? {};
  if (!validId(roomId) || !validId(targetId) || Number(roomId) === Number(targetId)) {
    fail(400, 'Выберите две разные аудитории');
  }
  return { sourceId: Number(roomId), targetId: Number(targetId) };
}

async function review({ sourceId, targetId }, userId, transaction) {
  const catalog = await roomCatalog(transaction);
  const source = catalog.find(({ id }) => id === sourceId);
  const target = catalog.find(({ id }) => id === targetId);
  if (!source || source.legacyLabel === null || source.mergedIntoId || !target?.enabled || target.buildingLegacy || target.mergedIntoId) {
    fail(400, 'Выберите аудиторию из старого расписания и действующую запись справочника');
  }

  const fields = { sourceId, targetId };
  const [counts] = await rows(`
    SELECT (SELECT count(*)::int FROM "ClassMeetings" WHERE "roomId" = :sourceId) AS meetings,
      (SELECT count(*)::int FROM "RoomClosures" WHERE "roomId" = :sourceId) AS closures
  `, fields, transaction);
  const overlaps = await rows(`
    WITH occupancy AS MATERIALIZED (
      SELECT meeting."roomId", meeting.id, meeting.title, meeting."startsAt", ${meetingEnd('meeting')} AS "endsAt", 'meeting' AS kind
      FROM "ClassMeetings" meeting WHERE meeting."roomId" IN (:sourceId, :targetId) AND meeting."cancelledAt" IS NULL
      UNION ALL
      SELECT "roomId", id, reason, "startsAt", "endsAt", 'closure' AS kind
      FROM "RoomClosures" WHERE "roomId" IN (:sourceId, :targetId) AND "cancelledAt" IS NULL
    )
    SELECT source.id AS "sourceEntryId", source.title AS "sourceTitle", source.kind AS "sourceKind",
      target.id AS "targetEntryId", target.title AS "targetTitle", target.kind AS "targetKind",
      GREATEST(source."startsAt", target."startsAt") AS "startsAt", LEAST(source."endsAt", target."endsAt") AS "endsAt"
    FROM occupancy source JOIN occupancy target ON source."startsAt" < target."endsAt" AND target."startsAt" < source."endsAt"
    WHERE source."roomId" = :sourceId AND target."roomId" = :targetId
    ORDER BY "startsAt", "sourceEntryId", "sourceKind", "targetEntryId", "targetKind" LIMIT 13
  `, fields, transaction);

  const preview = createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify(['room-merge', userId, sourceId, source.label, targetId, target.label, counts, overlaps])).digest('hex');
  return { source: source.label, target: target.label, counts, conflicts: overlaps.slice(0, 12), more: overlaps.length > 12, preview };
}

router.post('/rooms/:roomId/merge/preview', async (req, res) => {
  const data = await review(roomIds(req), req.user.id);
  res.set('Cache-Control', 'private, no-store').json({ data });
});

router.post('/rooms/:roomId/merge', async (req, res) => {
  const ids = roomIds(req);
  const expected = req.body?.preview;
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) fail(400, 'Сначала проверьте объединение');

  const data = await asAdmin(req.user, async (transaction) => {
    const report = await review(ids, req.user.id, transaction);
    if (report.conflicts.length || expected !== report.preview) fail(409, 'Занятость или справочник изменились. Проверьте объединение ещё раз');
    await rows(`
      UPDATE "ClassMeetings" SET "roomId" = :targetId, room = :label WHERE "roomId" = :sourceId;
      UPDATE "RoomClosures" SET "roomId" = :targetId WHERE "roomId" = :sourceId;
      UPDATE "CampusRooms" SET enabled = false, "mergedIntoId" = :targetId
        WHERE id = :sourceId OR "mergedIntoId" = :sourceId;
    `, { ...ids, label: report.target }, transaction);
    return { targetId: ids.targetId, ...report.counts };
  });
  res.json({ data });
});

module.exports = router;
