const { setTimeout: pause } = require("node:timers/promises");
const ReleaseEmail = require("../models/releaseEmail");
const User = require("../models/user");
const { getBaseUrl, getUrBackendClient, isOutboundEmailEnabled, sendFeatureUpdateEmail } = require("./emailService");

const MAX_ATTEMPTS = 3;
const RETRY_DELAY = 5 * 60 * 1000;
const SEND_LEASE = 15 * 60 * 1000;
const POLL_INTERVAL = 60 * 1000;
const SILENT_ROLLOUT_MARKER = "control:notes-storage-headline-copy";
const emailPattern = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
let status = "inactive";

async function deliver(release, user, update) {
  const id = release + ":" + user._id;
  const now = new Date();
  // The default MongoDB _id index keeps these records unique across replicas.
  await ReleaseEmail.updateOne({ _id: id }, {
    $setOnInsert: { release, state: "pending", attempts: 0, nextAttemptAt: now },
  }, { upsert: true }).catch((err) => {
    if (err.code !== 11000) throw err;
  });

  // If an instance exits during a send, another pass can recover the lease.
  await ReleaseEmail.updateOne(
    { _id: id, state: "sending", attempts: { $gte: MAX_ATTEMPTS }, nextAttemptAt: { $lte: now } },
    { $set: { state: "failed" } },
  );
  const claim = await ReleaseEmail.findOneAndUpdate({
    _id: id,
    state: { $in: ["pending", "sending", "retry"] },
    attempts: { $lt: MAX_ATTEMPTS },
    nextAttemptAt: { $lte: now },
  }, {
    $inc: { attempts: 1 },
    $set: { state: "sending", nextAttemptAt: new Date(now.getTime() + SEND_LEASE) },
  }, { new: true }).lean();
  if (!claim) return false;

  let result;
  try {
    result = await sendFeatureUpdateEmail(user.email, user.fullName || user.username, update);
  } catch (err) {
    console.error("[Release email] Unexpected send error:", err.message);
  }
  const state = result?.success ? "accepted" : claim.attempts < MAX_ATTEMPTS ? "retry" : "failed";
  await ReleaseEmail.updateOne({ _id: id, state: "sending", attempts: claim.attempts }, {
    $set: {
      state,
      ...(result?.id ? { providerId: String(result.id) } : {}),
      nextAttemptAt: state === "retry" ? new Date(Date.now() + RETRY_DELAY) : null,
    },
  });
  return state;
}

async function runReleaseEmails(release) {
  const campaignId = "campaign:" + release;
  let campaign = await ReleaseEmail.findById(campaignId).lean();
  if (!campaign) {
    await ReleaseEmail.updateOne({ _id: campaignId }, {
      $setOnInsert: { release, state: "pending", nextAttemptAt: new Date() },
    }, { upsert: true }).catch((err) => {
      if (err.code !== 11000) throw err;
    });
    campaign = await ReleaseEmail.findById(campaignId).lean();
  }
  if (campaign.state === "complete") return true;

  const update = {
    title: "A new SVVV Notes update is live",
    message: "SVVV Notes has been updated. Sign in to see the latest changes, browse study material, or continue your conversations.",
    url: getBaseUrl(),
    buttonText: "Open SVVV Notes",
  };
  const users = User.find({
    $or: [{ isEmailVerified: true }, { isAdmin: true }],
    $and: [{ $or: [
      { createdAt: { $lte: campaign.nextAttemptAt } },
      { createdAt: { $exists: false } },
    ] }],
  }, "email fullName username").lean().cursor();
  let accepted = 0;
  for await (const user of users) {
    if (!emailPattern.test(user.email || "") || /@google\.oauth$/i.test(user.email)) continue;
    const state = await deliver(release, user, update);
    if (state) {
      if (state === "accepted") accepted++;
      await pause(600);
    }
  }
  if (accepted) console.log(`[Release email] ${release.slice(0, 12)}: provider accepted ${accepted} new messages`);
  const pending = await ReleaseEmail.exists({
    release,
    _id: { $ne: campaignId },
    state: { $in: ["pending", "sending", "retry"] },
  });
  if (!pending) {
    await ReleaseEmail.updateOne({ _id: campaignId }, { $set: { state: "complete" } });
    const failed = await ReleaseEmail.countDocuments({ release, state: "failed" });
    console.log(`[Release email] ${release.slice(0, 12)}: campaign finished; ${failed} failed after retries`);
  }
  return !pending;
}

function startReleaseEmails() {
  const release = process.env.RENDER_GIT_COMMIT?.trim().toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(release || "")) return;
  if (!isOutboundEmailEnabled()) {
    status = "mail-paused";
    return;
  }
  if (!getUrBackendClient()) {
    status = "mail-unconfigured";
    return;
  }
  status = "scheduled";

  let running = false;
  async function poll() {
    if (running) return;
    running = true;
    status = "sending";
    try {
      // Bind this silent rollout to its first Render commit across restarts and replicas.
      const silentRollout = await ReleaseEmail.findOneAndUpdate(
        { _id: SILENT_ROLLOUT_MARKER },
        { $setOnInsert: { release, state: "complete" } },
        { upsert: true, new: true, timestamps: false },
      ).lean();
      if (silentRollout.release === release) {
        status = "mail-enabled; release-announcement-skipped";
        clearInterval(timer);
        return;
      }
      if (await runReleaseEmails(release)) {
        const [accepted, failed] = await Promise.all([
          ReleaseEmail.countDocuments({ release, state: "accepted" }),
          ReleaseEmail.countDocuments({ release, state: "failed" }),
        ]);
        status = `complete; accepted=${accepted}; failed=${failed}`;
        clearInterval(timer);
      } else {
        status = "retrying";
      }
    } catch (err) {
      status = "worker-error";
      console.error("[Release email] Worker failed:", err.message);
    } finally {
      running = false;
    }
  }
  setTimeout(poll, 8000).unref();
  const timer = setInterval(poll, POLL_INTERVAL).unref();
}

module.exports = { startReleaseEmails, getReleaseEmailStatus: () => status };
