const mongoose = require('mongoose');

const block = new mongoose.Schema({
  kind: { type: String, enum: ['text', 'code', 'practice'], required: true },
  text: { type: String, required: true, maxlength: 12000 },
}, { _id: false });
const snapshot = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  blocks: { type: [block], default: [] },
}, { _id: false });

const groupMaterial = new mongoose.Schema({
  _id: { type: String, required: true },
  draft: snapshot,
  published: snapshot,
  revision: { type: Number, required: true },
  publishedRevision: { type: Number, default: null },
  publishedAt: { type: Date, default: null },
  editedBy: { type: Number, required: true },
}, { timestamps: true, bufferCommands: false });

module.exports = mongoose.model('GroupMaterial', groupMaterial);
