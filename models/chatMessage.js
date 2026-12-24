const mongoose = require("mongoose");

const chatMessageSchema = new mongoose.Schema({
  thread: { type: String, required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  body: { type: String, required: true, trim: true, maxlength: 2000 },
}, { timestamps: true });

chatMessageSchema.index({ thread: 1, _id: -1 });
chatMessageSchema.index({ sender: 1, _id: -1 });
chatMessageSchema.index({ recipient: 1, _id: -1 });

module.exports = mongoose.model("ChatMessage", chatMessageSchema);
