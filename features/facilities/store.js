const { fail, rows, validId } = require('../academic/store');

const clean = (value) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const roomKey = (value) => clean(value).toLowerCase();
const roomLabel = (room, building) => `CASE WHEN ${building}."legacy" THEN ${room}.number ELSE ${building}.name || ' / ' || ${room}.number END`;
const catalogQuery = `
  SELECT room.*, building.name AS "buildingName", building.address, building."legacy" AS "buildingLegacy",
    ${roomLabel('room', 'building')} AS label
  FROM "CampusRooms" room JOIN "CampusBuildings" building ON building.id = room."buildingId"
`;

function roomCatalog(transaction) {
  return rows(`${catalogQuery} ORDER BY building.name, room.number, room.id`, {}, transaction);
}

function matchRoom(catalog, id, label) {
  const resolve = (room) => room?.mergedIntoId ? catalog.find((item) => item.id === room.mergedIntoId) : room;
  if (id !== undefined && id !== null && id !== '') {
    if (!validId(id)) fail(400, 'Проверьте код аудитории');
    const room = resolve(catalog.find((item) => item.id === Number(id)));
    if (!room?.enabled) fail(400, 'Аудитория с этим кодом отсутствует или закрыта');
    return room;
  }

  const key = roomKey(label);
  const source = key ? catalog.filter((item) => roomKey(item.label) === key || item.legacyLabel === key) : [];
  const matches = [...new Set(source.map(resolve).filter(Boolean))];
  if (matches.length > 1) fail(400, 'Название неоднозначно. Укажите код аудитории из справочника');
  if (!matches[0]?.enabled) fail(400, 'Выберите действующую аудиторию из справочника');
  return matches[0];
}

async function requireRoom(id, label, transaction) {
  if (!validId(id)) return matchRoom(await roomCatalog(transaction), id, label);
  const catalog = await rows(`${catalogQuery} WHERE room.id = :id OR room.id = (SELECT "mergedIntoId" FROM "CampusRooms" WHERE id = :id)`, { id }, transaction);
  return matchRoom(catalog, id, label);
}

const meetingEnd = (alias) => `${alias}."startsAt" + make_interval(mins => ${alias}."durationMinutes")`;

module.exports = { clean, roomKey, roomLabel, roomCatalog, matchRoom, requireRoom, meetingEnd };
