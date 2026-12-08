const mongoose = require('mongoose');
const { connectMongo } = require('../../../db/mongo/db');
const LessonMaterial = require('../../../db/mongo/models/lessonMaterial');
const lessons = require('./demo-content');

async function seedMaterials() {
  require('dotenv').config({ quiet: true });
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required to seed lesson materials');
  try {
    await connectMongo();
    for (const { key, blocks } of lessons) {
      const now = new Date();
      await LessonMaterial.updateOne({ _id: key }, {
        $setOnInsert: { blocks, createdAt: now, updatedAt: now },
      }, { upsert: true, timestamps: false, runValidators: true });
    }
  } finally {
    await mongoose.disconnect();
  }
}

seedMaterials().catch((error) => {
  console.error('Unable to seed lesson materials:', error.message);
  process.exitCode = 1;
});
