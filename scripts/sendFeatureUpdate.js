require("dotenv").config();
const mongoose = require("mongoose");
const { broadcastFeatureUpdate, getBaseUrl, isOutboundEmailEnabled } = require("../utils/emailService");

function getArg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  if (!isOutboundEmailEnabled()) throw new Error("SVVV Notes outbound email is paused.");
  const update = {
    title: getArg("title") || process.env.FEATURE_UPDATE_TITLE,
    message: getArg("message") || process.env.FEATURE_UPDATE_MESSAGE,
    url: getArg("url") || process.env.FEATURE_UPDATE_URL || getBaseUrl(),
    buttonText: getArg("button") || process.env.FEATURE_UPDATE_BUTTON || "See What’s New",
  };

  if (!update.title || !update.message) {
    throw new Error(
      'Usage: npm run email:feature-update -- --title "Feature name" --message "What changed" [--url "https://..."]',
    );
  }
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI is required to load verified recipients.");
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const result = await broadcastFeatureUpdate(update);
  console.log(result.alreadyComplete ? "This update was already announced. No email sent."
    : `Provider accepted ${result.sentCount} new emails. Review ${result.failedCount} unresolved deliveries.`);
  if (result.sentCount !== result.totalRecipients) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error("[Feature update failed]", error.message || error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
