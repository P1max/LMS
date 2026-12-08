const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  groupId: { type: Number, required: true },
  courseId: { type: Number, required: true },
  lessonId: { type: Number, default: null },
  authorId: { type: Number, required: true },
  author: { type: String, required: true, maxlength: 254 },
  authorRole: { type: String, enum: ['student', 'teacher', 'admin'], required: true },
  clientId: { type: String, required: true },
  text: { type: String, required: true, maxlength: 1000 },
}, { timestamps: true, bufferCommands: false });

schema.index({ groupId: 1, courseId: 1, _id: -1 });
schema.index({ groupId: 1, courseId: 1, authorId: 1, clientId: 1 }, { unique: true });

module.exports = mongoose.model('DiscussionMessage', schema);
