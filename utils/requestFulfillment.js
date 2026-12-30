const NoteRequest = require("../models/noteRequest");
const User = require("../models/user");
const cache = require("./cache");
const { sendNoteRequestFulfilledEmail } = require("./emailService");

async function fulfillWithApprovedNote(requestId, note) {
  if (note.status !== "approved") return false;

  // Only the first approved response to an open request may notify the student.
  const request = await NoteRequest.findOneAndUpdate(
    { _id: requestId, status: "Open" },
    { $set: { status: "Fulfilled", fulfilledWith: note._id } },
    { new: true },
  );
  if (!request) return false;
  cache.invalidate("requests:*");

  // An uploader already receives the moderation result for their own note.
  if (request.requestedBy.equals(note.uploadedBy)) return true;
  try {
    const [recipient, uploader] = await Promise.all([
      User.findById(request.requestedBy, "email fullName username").lean(),
      User.findById(note.uploadedBy, "fullName username").lean(),
    ]);
    if (recipient?.email && !/@google\.oauth$/i.test(recipient.email)) {
      const result = await sendNoteRequestFulfilledEmail(
        recipient.email, recipient.fullName || recipient.username || "Student",
        request, note, uploader,
      );
      if (!result.success) console.error("[Request fulfilled email]", result.error);
    }
  } catch (error) {
    console.error("[Request fulfilled email]", error.message);
  }
  return true;
}

module.exports = { fulfillWithApprovedNote };
