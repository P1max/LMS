const GroupMaterial = require('../../../db/mongo/models/groupMaterial');
const { isMongoConnected } = require('../../../db/mongo/db');
const { fail } = require('../academic/store');

function requireMaterials() {
  if (!isMongoConnected()) fail(503, 'Материалы временно недоступны');
}

async function publishedLessons(lessons) {
  if (!lessons.length) return [];
  requireMaterials();
  const keys = lessons.map(({ materialKey }) => materialKey);
  const documents = await GroupMaterial.find({ _id: { $in: keys }, publishedAt: { $ne: null } })
    .select('published.title').lean();
  const titles = new Map(documents.map((document) => [document._id, document.published.title]));
  return lessons.filter(({ materialKey }) => titles.has(materialKey))
    .map(({ id, position, materialKey }) => ({ id, position, title: titles.get(materialKey) }));
}

module.exports = { requireMaterials, publishedLessons };
