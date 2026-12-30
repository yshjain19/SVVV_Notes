const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");
const User = require("../models/user");
const Note = require("../models/note");
const Request = require("../models/noteRequest");
const cache = require("../utils/cache");

// Replace mail functions before controllers import them. No external deliveries.
const mail = require("../utils/emailService");
const outbox = [];
for (const name of ["broadcastNoteRequest", "sendNoteRequestCreatedEmail",
  "sendNoteUploadConfirmationEmail", "sendNoteRequestFulfilledEmail", "sendNoteModerationEmail"]) {
  mail[name] = async (...args) => {
    outbox.push({ name, args });
    return { success: true };
  };
}
const requests = require("../controllers/requests");
const notes = require("../controllers/notes");
const admin = require("../controllers/admin");
const sent = name => outbox.filter(m => m.name === name);
const fulfilled = () => sent("sendNoteRequestFulfilledEmail");
const db = "svvv_test_" + randomUUID().replaceAll("-", "");
let owner, peer, moderator;
before(async () => {
  // Never read the application's connection string.
  await mongoose.connect("mongodb://127.0.0.1:27017/" + db, { serverSelectionTimeoutMS: 3000 });
  [owner, peer, moderator] = await User.create(["owner", "peer", "moderator"].map(username => ({
    username, email: username + "@example.invalid", isAdmin: username === "moderator",
  })));
});
after(async () => {
  try {
    if (mongoose.connection.name === db && mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
  }
});
beforeEach(() => { cache.clear(); outbox.length = 0; });

async function run(handler, user, opts = {}, locals = {}) {
  let result;
  const res = { locals, redirect(url) { result = url; }, render(view, data) { result = data; } };
  await handler({ user, flash() {}, query: {}, body: {}, params: {}, ...opts }, res, err => { throw err; });
  return result;
}
const fields = { course: "B.Tech CSE", subject: "DBMS", semester: "V" };
async function ask(notifyClassmates = "no") {
  const body = { request: { ...fields, title: randomUUID(), notifyClassmates } };
  const url = await run(requests.create, owner, { body });
  return Request.findById(url.split("/").pop());
}
async function upload(request) {
  const note = { ...fields, title: randomUUID() };
  const url = await run(notes.create, peer, {
    body: { note, requestId: String(request._id) },
    file: { path: "https://example.invalid/answer.pdf", mimetype: "application/pdf" },
  });
  return Note.findById(url.split("/").pop());
}
const review = (handler, note) => run(handler, moderator, { params: { id: note.id } });
const read = request => Request.findById(request._id);
const open = async () => (await run(requests.index, owner, { query: { status: "Open" } })).requests;

test("two students and a moderator: only approval links a readable PDF and sends one email", async () => {
  const request = await ask();
  assert.equal(sent("sendNoteRequestCreatedEmail").length, 1);
  assert.equal(sent("broadcastNoteRequest").length, 0);
  const note = await upload(request);
  assert.ok(note.proposedFor.equals(request._id));
  assert.equal(note.status, "pending");
  assert.equal((await read(request)).status, "Open");
  assert.equal(fulfilled().length, 0);
  assert.ok((await open()).some(r => r._id.equals(request._id)));
  await run(requests.index, owner); // warm the default list cache
  await review(admin.approveNote, note);
  await review(admin.approveNote, note);
  const result = await read(request);
  assert.equal(result.status, "Fulfilled");
  assert.ok(result.fulfilledWith.equals(note._id));
  assert.equal((await Note.findById(note.id)).status, "approved");
  assert.ok(!(await open()).some(r => r._id.equals(request._id)));
  const list = await run(requests.index, owner);
  assert.ok(list.requests.find(r => r._id.equals(request._id)).fulfilledWith._id.equals(note._id));
  assert.equal(fulfilled().length, 1);
  assert.equal(fulfilled()[0].args[0], owner.email);
  assert.equal(fulfilled()[0].args[3].id, note.id);
  assert.equal(fulfilled()[0].args[4].username, peer.username);
});

test("rejecting or deleting pending responses leaves the request open", async () => {
  const request = await ask("yes");
  assert.equal(sent("broadcastNoteRequest").length, 1);
  const rejected = await upload(request);
  await review(admin.rejectNote, rejected);
  const deleted = await upload(request);
  await run(notes.destroy, peer, {}, { note: deleted });
  assert.equal(await Note.findById(deleted.id), null);
  assert.equal((await read(request)).status, "Open");
  assert.equal(fulfilled().length, 0);
});

test("competing approvals through both admin controls select one winner", async () => {
  const request = await ask();
  const a = await upload(request);
  const b = await upload(request);
  await Promise.all([review(admin.toggleVerifyNote, a), review(admin.approveNote, b)]);
  assert.equal(fulfilled().length, 1);
  assert.ok((await read(request)).fulfilledWith.equals(fulfilled()[0].args[3]._id));
});

test("manual resolution, reopen and dashboard approval respect pending status", async () => {
  const request = await ask();
  const note = await upload(request);
  const params = { id: request.id };
  await run(requests.fulfill, owner, { params, body: { noteId: note.id } });
  assert.equal((await read(request)).status, "Open");
  await run(requests.fulfill, owner, { params });
  assert.equal((await read(request)).status, "Fulfilled");
  assert.equal(fulfilled().length, 0);
  await run(requests.fulfill, owner, { params });
  assert.equal((await read(request)).status, "Open");
  await review(admin.toggleVerifyNote, note);
  assert.equal(fulfilled().length, 1);
  await run(requests.fulfill, owner, { params });
  assert.equal((await read(request)).fulfilledWith, undefined);
  assert.equal((await read(request)).status, "Open");
});
