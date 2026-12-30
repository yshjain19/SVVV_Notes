const mongoose = require("mongoose");

const releaseEmailSchema = new mongoose.Schema({
  _id: String,
  release: { type: String, required: true, index: true },
  state: { type: String, enum: ["pending", "sending", "retry", "accepted", "failed", "complete"], required: true },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: Date,
  providerId: String,
  expiresAt: { type: Date, expires: 0 }, // Only short-lived sign-in receipts expire.
}, { timestamps: true, versionKey: false });

module.exports = mongoose.model("ReleaseEmail", releaseEmailSchema);
