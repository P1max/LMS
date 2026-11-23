const mongoose = require('mongoose');

const blockSchema = new mongoose.Schema({
  kind: { type: String, enum: ['text', 'code', 'practice'], required: true },
  text: { type: String, required: true, maxlength: 12000 },
}, { _id: false });

const materialSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  blocks: { type: [blockSchema], required: true },
}, { timestamps: true });

module.exports = mongoose.model('LessonMaterial', materialSchema);
