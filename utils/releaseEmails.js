const { createHash } = require("node:crypto");
const { setTimeout: pause } = require("node:timers/promises");
const ReleaseEmail = require("../models/releaseEmail");
const User = require("../models/user");

const digest = value => createHash("sha256").update(value).digest("hex");
function inboxKey(email) {
  const [local, host] = email.trim().toLowerCase().split("@");
  if (host !== "gmail.com" && host !== "googlemail.com") return local + "@" + host;
  return local.split("+")[0].replaceAll(".", "") + "@gmail.com";
}

// Reserve before calling the provider. Never reclaim an ambiguous send after a
// timeout or restart: the provider might already have accepted the message.
async function sendOnce(release, recipient, send, expiresAt) {
  const _id = release + ":" + digest(recipient);
  try {
    await ReleaseEmail.create({ _id, release, state: "sending", attempts: 1, expiresAt });
  } catch (err) {
    if (err.code === 11000) return { success: false, skipped: true };
    throw err;
  }
  let result;
  try {
    result = await send();
    return result;
  } finally {
    await ReleaseEmail.updateOne({ _id }, { $set: {
      state: result?.success ? "accepted" : "failed",
      providerId: result?.id || null,
    } });
  }
}

function prepareUpdate(update) {
  const title = update?.title?.trim();
  const points = (update?.message || "").split(/\r?\n/)
    .map(line => line.trim().replace(/^[-*•]\s+/, "")).filter(Boolean);
  if (!title || !points.length || /[\r\n]/.test(title)) throw new Error("Provide a title and at least one change.");
  if (/^a new svvv notes update is live$/i.test(title) || /^svvv notes has been updated\./i.test(points[0])) {
    throw new Error("Describe what students can do in this update.");
  }
  // Changes to the subject, button or deployment must not resend the same news.
  const identity = points.map(p => p.toLowerCase().replace(/\s+/g, " ").replace(/[.!]+$/, "")).sort();
  return { ...update, title, points, message: points.join("\n"), release: "feature:" + digest(JSON.stringify(identity)) };
}

async function broadcast(update, send) {
  const prepared = prepareUpdate(update);
  const { release } = prepared;
  const campaign = await ReleaseEmail.findOneAndUpdate(
    { _id: "campaign:" + release },
    { $setOnInsert: { release, state: "pending", nextAttemptAt: new Date() } },
    { upsert: true, new: true },
  ).lean();
  if (campaign.state === "complete") return { totalRecipients: 0, sentCount: 0, alreadyComplete: true };
  const users = User.find({
    $or: [{ isEmailVerified: true }, { isAdmin: true }],
    $and: [{ $or: [{ createdAt: { $lte: campaign.nextAttemptAt } }, { createdAt: { $exists: false } }] }],
  }, "email fullName username").lean().cursor();
  let sentCount = 0;
  for await (const user of users) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email || "") || /@google\.oauth$/i.test(user.email)) continue;
    const result = await sendOnce(release, inboxKey(user.email), () =>
      send(user.email, user.fullName || user.username || "Student", prepared));
    if (result.success) sentCount++;
    if (!result.skipped) await pause(600);
  }
  const failedCount = await ReleaseEmail.countDocuments({ release, state: { $in: ["failed", "sending"] } });
  if (!failedCount) await ReleaseEmail.updateOne({ _id: campaign._id }, { $set: { state: "complete" } });
  return { sentCount, totalRecipients: sentCount + failedCount, failedCount };
}

module.exports = { broadcast, prepareUpdate, sendOnce };
