const { randomBytes } = require("node:crypto");
const router = require("express").Router();
const { rateLimit } = require("express-rate-limit");
const mongoose = require("mongoose");
const ChatMessage = require("../models/chatMessage");
const User = require("../models/user");
const { isLoggedIn } = require("../middleware");

const PAGE_SIZE = 50;
const DIRECTORY_PAGE_SIZE = 24;
const profileFields = "fullName username";
const sendLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
});
const handle = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.use(isLoggedIn, (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
  next();
});

router.get("/", handle(async (req, res) => {
  const userId = req.user._id;
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
  const requestedPage = typeof req.query.page === "string" ? Number(req.query.page) : 1;
  const filter = {};
  if (q) {
    const prefix = "^" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { username: { $regex: prefix, $options: "i" } },
      { fullName: { $regex: prefix, $options: "i" } },
    ];
  }
  const memberCount = await User.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(memberCount / DIRECTORY_PAGE_SIZE));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(Math.max(1, requestedPage), totalPages) : 1;
  const members = await User.find(filter, profileFields)
    .sort({ username: 1, _id: 1 })
    .skip((page - 1) * DIRECTORY_PAGE_SIZE)
    .limit(DIRECTORY_PAGE_SIZE)
    .lean();
  const recent = await ChatMessage.aggregate([
    { $match: { $or: [{ sender: userId }, { recipient: userId }] } },
    { $sort: { _id: -1 } },
    {
      $group: {
        _id: { $cond: [{ $eq: ["$sender", userId] }, "$recipient", "$sender"] },
        messageId: { $first: "$_id" },
        body: { $first: "$body" },
      },
    },
    { $sort: { messageId: -1 } },
    { $limit: PAGE_SIZE },
  ]);
  const peers = await User.find({ _id: { $in: recent.map(({ _id }) => _id) } }, profileFields).lean();
  const peersById = new Map(peers.map((user) => [String(user._id), user]));
  const threads = recent.flatMap((item) => {
    const peer = peersById.get(String(item._id));
    return peer ? [{ peer, body: item.body }] : [];
  });

  res.render("chats/index", { pageTitle: "Chats | SVVV Notes", threads, members, q, memberCount, page, totalPages });
}));

router.param("peerId", (req, res, next, peerId) => {
  if (!mongoose.isObjectIdOrHexString(peerId) || req.user._id.equals(peerId)) {
    return res.redirect("/chats");
  }
  User.findById(peerId, profileFields).lean().then((peer) => {
    if (!peer) {
      req.flash("error", "That member could not be found.");
      return res.redirect("/chats");
    }
    req.chatPeer = peer;
    req.chatThread = [String(req.user._id), String(peer._id)].sort().join(":");
    next();
  }).catch(next);
});

router.get("/:peerId", handle(async (req, res) => {
  const filter = { thread: req.chatThread };
  const before = req.query.before;
  if (typeof before === "string" && mongoose.isObjectIdOrHexString(before)) {
    filter._id = { $lt: before };
  }
  const messages = await ChatMessage.find(filter).sort({ _id: -1 }).limit(PAGE_SIZE + 1).lean();
  const hasOlder = messages.length > PAGE_SIZE;
  if (hasOlder) messages.pop();
  messages.reverse();
  req.session.chatToken ||= randomBytes(32).toString("hex");
  res.render("chats/thread", {
    pageTitle: "Conversation | SVVV Notes",
    peer: req.chatPeer,
    messages,
    olderThan: hasOlder ? messages[0]._id : null,
    chatToken: req.session.chatToken,
  });
}));

router.post("/:peerId", sendLimit, handle(async (req, res) => {
  if (!req.session.chatToken || req.body?.chatToken !== req.session.chatToken) {
    return res.status(403).send("Reload the conversation before sending a message.");
  }
  const body = typeof req.body.message === "string" ? req.body.message.trim() : "";
  const destination = "/chats/" + req.chatPeer._id;
  if (!body || body.length > 2000) {
    req.flash("error", "Enter a message between 1 and 2,000 characters.");
    return res.redirect(303, destination);
  }
  await ChatMessage.create({
    thread: req.chatThread,
    sender: req.user._id,
    recipient: req.chatPeer._id,
    body,
  });
  res.redirect(303, destination + "#latest");
}));

module.exports = router;
