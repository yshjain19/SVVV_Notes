const { before, after, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");

// Stub the transport before loading the application. No real API calls.
const messages = [];
const sdkPath = require.resolve("@urbackend/sdk");
require.cache[sdkPath] = {
  id: sdkPath, filename: sdkPath, loaded: true,
  exports: () => ({ mail: { send: async payload => {
    messages.push(payload);
    return { id: "mock-" + messages.length };
  } } }),
};
Object.assign(process.env, {
  BASE_URL: "https://svvvnotes.bitbros.in",
  URBACKEND_SECRET_KEY: "mock",
  SVVV_OUTBOUND_EMAIL_ENABLED: "true",
  URBACKEND_OTP_TEMPLATE: "",
  URBACKEND_WELCOME_TEMPLATE: "",
});
const service = require("../utils/emailService");
const { sendOnce, prepareUpdate } = require("../utils/releaseEmails");
const User = require("../models/user");
const users = require("../controllers/users");
const passport = require("../config/passport");
const db = "svvv_mail_test_" + randomUUID().replaceAll("-", "");
before(async () => {
  await mongoose.connect("mongodb://127.0.0.1:27017/" + db, { serverSelectionTimeoutMS: 3000 });
});
after(async () => {
  try {
    if (mongoose.connection.name === db && mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  } finally { await mongoose.disconnect(); }
});
beforeEach(() => { messages.length = 0; });

const update = {
  title: "Use a PDF that is already in the library",
  message: "Open your request and select a suggested PDF.\nChoose Use this note, then confirm.",
  url: "https://svvvnotes.bitbros.in/requests",
};

test("two deploys, Gmail aliases and a manual run share one delivery per inbox", async () => {
  await User.create([
    { username: "one", email: "test.learner@gmail.com", isEmailVerified: true },
    { username: "two", email: "testlearner+notes@gmail.com", isEmailVerified: true },
    { username: "three", email: "other@example.invalid", isEmailVerified: true },
    { username: "unverified", email: "unverified@example.invalid" },
  ]);
  await Promise.all([service.broadcastFeatureUpdate(update), service.broadcastFeatureUpdate(update)]);
  await service.broadcastFeatureUpdate({ ...update, title: "New subject", url: undefined });
  assert.equal(messages.length, 2);
  assert.ok(messages.some(m => m.to === "other@example.invalid"));
  for (const m of messages) {
    assert.match(m.html, /https:\/\/svvv-notes.onrender.com\/requests/);
    assert.equal(m.html.match(/<li /g).length, 2);
    assert.doesNotMatch(m.html + m.text, /bitbros|If the button|A new SVVV Notes update is live/);
  }
  await service.broadcastFeatureUpdate({ title: "Filters", message: "Keep your filters when switching tabs." });
  assert.equal(messages.length, 4);
});

test("do not retry an ambiguous provider result", async () => {
  let calls = 0;
  const send = () => sendOnce("test-timeout", "recipient", async () => {
    calls++;
    throw Error("timeout");
  });
  await assert.rejects(send, /timeout/);
  assert.equal((await send()).skipped, true);
  assert.equal(calls, 1);
  assert.throws(() => prepareUpdate({ title: "A new SVVV Notes update is live", message: "Test" }));
});

const res = { redirect() {} };
const next = err => { throw err; };
function request(user, attempt) {
  const req = { user, session: { signInAttempt: attempt }, sessionID: randomUUID(),
    body: {}, flash() {}, logout(done) { done(); }, login(u, done) { done(); } };
  users.captureSignIn(req, res, () => {});
  return req;
}
test("a repeated password submission sends one alert, a separate login sends another", async () => {
  const user = await User.findOne({ username: "one" });
  await Promise.all([1, 2].map(() => users.login(request(user, "same"), res, next)));
  assert.equal(messages.length, 1);
  await users.login(request(user, "new-session"), res, next);
  assert.equal(messages.length, 2);
  assert.doesNotMatch(messages[0].html + messages[0].text, /bitbros|If the button/);
});

test("first Google callback combines sign-in and welcome, later login stays separate", async () => {
  const profile = { id: "mock-user", displayName: "Test", emails: [{ value: "mockuser@example.invalid" }] };
  const googleUser = () => new Promise((resolve, reject) => {
    passport._strategy("google")._verify("", "", profile, (err, user) => err ? reject(err) : resolve(user));
  });
  const user = await googleUser();
  assert.equal(messages.length, 0);
  await Promise.all([1, 2].map(() => users.googleCallback(request(user, "google-1"), res, next)));
  assert.equal(messages.length, 1);
  assert.match(messages[0].subject, /Welcome/);
  assert.match(messages[0].html, /Google/);
  await users.googleCallback(request(await googleUser(), "google-2"), res, next);
  assert.equal(messages.length, 2);
  assert.match(messages[1].subject, /New sign-in/);
});

test("concurrent unverified sign-ins keep one OTP and verification sends one welcome", async () => {
  const user = await User.findOne({ username: "unverified" });
  await Promise.all([1, 2].map(() => users.login(request(user, "otp"), res, next)));
  assert.equal(messages.length, 1);
  const saved = await User.findById(user._id);
  assert.ok(messages[0].html.includes(saved.otp.code));
  const body = { email: saved.email, otp: saved.otp.code };
  await Promise.all([1, 2].map(() => users.verifyOTP({ ...request(user, "verify"), body }, res, next)));
  assert.equal(messages.length, 2);
  assert.match(messages[1].subject, /Welcome/);
});

test("registration sends only the verification code and password resets use the live site", async () => {
  const body = { username: "registered", email: "registered@example.invalid", password: randomUUID() };
  const redirects = [];
  await users.register({ body, flash() {} }, { redirect: url => redirects.push(url) }, next);
  assert.match(redirects[0], /verify-otp/);
  assert.equal(messages.length, 1);
  assert.ok(messages[0].html.includes((await User.findOne({ email: body.email })).otp.code));
  await service.sendPasswordResetEmail(body.email, "https://svvvnotes.bitbros.in/reset-password/example", "Student");
  assert.match(messages[1].html, /https:\/\/svvv-notes.onrender.com\/reset-password\/example/);
  assert.doesNotMatch(messages[1].html, /bitbros|fallback-box/);
});

test("all built-in emails include readable text and a matching responsive HTML version", async () => {
  const to = "student@example.invalid";
  const name = "Student <demo>";
  const note = { _id: "n1", title: "Graphs & trees", status: "rejected", rejectionReason: "Replace <page 2>" };
  const request = { _id: "r1", title: "Revision", subject: "DSA & algorithms", course: "B.Tech", semester: "V" };
  await service.sendOTPEmail(to, "123456", name);
  await service.sendPasswordResetEmail(to, "example", name);
  await service.sendWelcomeEmail(to, name);
  await service.sendAccountActivityEmail(to, name, "login", { method: "Google" });
  await service.sendAccountActivityEmail(to, name, "logout");
  await service.sendNoteRequestBroadcastEmail(to, name, request, {});
  await service.sendNoteRequestCreatedEmail(to, name, request);
  await service.sendNoteRequestFulfilledEmail(to, name, request, note, {});
  await service.sendNoteUploadConfirmationEmail(to, name, note, request);
  await service.sendNoteModerationEmail(to, name, note);
  await service.sendNoteModerationEmail(to, name, { ...note, status: "approved" });
  await service.sendFeatureUpdateEmail(to, name, update);
  assert.equal(messages.length, 12);
  for (const { html, text } of messages) {
    assert.match(html, /Student &lt;demo&gt;/);
    assert.match(html, /max-width: 520px/);
    assert.match(text, /Hi Student <demo>,/);
    assert.doesNotMatch(html, /<demo>|<script|<img|<page 2>|bitbros/);
    assert.doesNotMatch(text, /<table|<div|bitbros/);
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      assert.ok(text.includes(href.replaceAll("&amp;", "&")));
    }
  }
  assert.doesNotMatch(messages[0].subject, /123456/);
  assert.match(messages[0].text, /123456/);
  assert.match(messages[9].text, /Replace <page 2>/);
  assert.doesNotMatch(messages[10].text, /Replace/);
});
