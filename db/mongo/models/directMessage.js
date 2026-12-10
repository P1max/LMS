const mongoose = require('mongoose');

// Личная переписка двух пользователей. conversation = "меньший id:больший id".
const schema = new mongoose.Schema({
  conversation: { type: String, required: true },
  fromId: { type: Number, required: true },
  toId: { type: Number, required: true },
  clientId: { type: String, required: true },
  text: { type: String, required: true, maxlength: 1000 },
  readAt: { type: Date, default: null },
}, { timestamps: true, bufferCommands: false });

schema.index({ conversation: 1, _id: -1 });
schema.index({ fromId: 1, clientId: 1 }, { unique: true });
schema.index({ toId: 1, readAt: 1 });

module.exports = mongoose.model('DirectMessage', schema);
