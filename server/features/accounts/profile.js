const { randomUUID } = require('node:crypto');
const sharp = require('sharp');
const { User } = require('../../../db/postgres/models');
const { fail, rows } = require('../academic/store');
const { limit, redisReady } = require('../../services/redis');

const supportedTypes = ['image/jpeg', 'image/png', 'image/webp'];
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');

function identifyImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer.subarray(0, 8).equals(pngSignature)) return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function updateProfile(req, res) {
  const name = typeof req.body?.displayName === 'string' ? req.body.displayName.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 90 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    fail(400, 'Укажите имя длиной от 2 до 90 символов');
  }
  await User.update({ displayName: name }, { where: { id: req.user.id } });
  res.json({ data: { displayName: name } });
}

async function readAvatar(req, res) {
  const [avatar] = await rows('SELECT image FROM "UserAvatars" WHERE "userId" = :id', { id: req.user.id });
  if (!avatar) fail(404, 'Фото профиля отсутствует');
  res.set({
    'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  }).send(avatar.image);
}

async function avatarLimit(req, _res, next) {
  if (redisReady() !== null) await limit(`lms:avatar:${req.user.id}`, 12, 60);
  next();
}

async function updateAvatar(req, res) {
  const type = req.is(supportedTypes);
  if (!type || identifyImage(req.body) !== type) fail(415, 'Выберите изображение JPEG, PNG или WebP');
  let image;
  try {
    image = await sharp(req.body, { limitInputPixels: 18000000, autoOrient: true })
      .resize(320, 320, { fit: 'cover', position: 'centre' }).webp({ quality: 82 }).toBuffer();
  } catch {
    fail(422, 'Фото повреждено или слишком большое. Выберите другое изображение');
  }
  const version = randomUUID();
  await rows(`INSERT INTO "UserAvatars" ("userId", image, version) VALUES (:id, :image, :version)
    ON CONFLICT ("userId") DO UPDATE SET image = EXCLUDED.image, version = EXCLUDED.version`,
  { id: req.user.id, image, version });
  res.json({ data: { avatarVersion: version } });
}

async function removeAvatar(req, res) {
  await rows('DELETE FROM "UserAvatars" WHERE "userId" = :id', { id: req.user.id });
  res.json({ data: { avatarVersion: null } });
}

module.exports = { supportedTypes, updateProfile, readAvatar, updateAvatar, removeAvatar, avatarLimit };
