const mongoose = require("mongoose");
const NoteRequest = require("../models/noteRequest");
const Note = require("../models/note");
const Subject = require("../models/subject");
const {
  broadcastNoteRequest,
  sendNoteRequestCreatedEmail,
} = require("../utils/emailService");
const { fulfillWithApprovedNote } = require("../utils/requestFulfillment");
const cache = require("../utils/cache");

exports.index = async (req, res, next) => {
  try {
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const rawSemester = typeof req.query.semester === "string" ? req.query.semester.trim() : "";
    const rawCourse = typeof req.query.course === "string" ? req.query.course.trim() : "";
    const rawStatus = typeof req.query.status === "string" ? req.query.status.trim() : "all";
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = 12;
    const skip = (page - 1) * limit;

    const filter = {};

    if (rawStatus && rawStatus !== "all") {
      filter.status = rawStatus;
    }
    if (rawSemester) {
      filter.semester = rawSemester;
    }
    if (rawCourse) {
      filter.course = rawCourse;
    }

    if (rawQ) {
      const escapedQ = rawQ.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { title: { $regex: escapedQ, $options: "i" } },
        { subject: { $regex: escapedQ, $options: "i" } },
        { description: { $regex: escapedQ, $options: "i" } },
      ];
    }

    const fetchStatusCounts = async () => {
      const [openCount, fulfilledCount] = await Promise.all([
        NoteRequest.countDocuments({ status: "Open" }),
        NoteRequest.countDocuments({ status: "Fulfilled" }),
      ]);
      return { totalOpenCount: openCount, totalFulfilledCount: fulfilledCount };
    };

    const isDefaultQuery = !rawQ && !rawSemester && !rawCourse && rawStatus === "all" && page === 1;

    const fetchRequestsData = async () => {
      const [requestsList, count] = await Promise.all([
        NoteRequest.find(filter)
          .select("title subject course semester description requestedBy status fulfilledWith createdAt")
          .populate("requestedBy", "username fullName avatar")
          .populate({ path: "fulfilledWith", select: "title", match: { status: "approved" } })
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        NoteRequest.countDocuments(filter),
      ]);
      return { requests: requestsList, totalMatchingCount: count };
    };

    const [{ requests, totalMatchingCount }, { totalOpenCount, totalFulfilledCount }] = await Promise.all([
      isDefaultQuery ? cache.wrap("requests:default_page1", 60, fetchRequestsData) : fetchRequestsData(),
      cache.wrap("requests:status_counts", 60, fetchStatusCounts),
    ]);

    const totalPages = Math.ceil(totalMatchingCount / limit) || 1;
    const queryDesc = rawQ ? `matching "${rawQ}"` : "";
    const semDesc = rawSemester ? `for Semester ${rawSemester}` : "";
    const filterDesc = [queryDesc, semDesc].filter(Boolean).join(" ");
    const metaDescription = filterDesc
      ? `Browse student note requests ${filterDesc} on SVVV Notes. Help classmates by sharing study materials.`
      : "Need study materials? Browse student requests or request notes from classmates across SVVV CSE semesters.";

    res.render("requests/index", {
      pageTitle: "Request Notes | SVVV_Notes",
      metaDescription,
      requests,
      q: rawQ,
      semester: rawSemester,
      course: rawCourse,
      status: rawStatus,
      totalOpenCount,
      totalFulfilledCount,
      currentPage: page,
      totalPages,
      totalMatchingCount,
    });
  } catch (error) {
    next(error);
  }
};

exports.renderNewForm = (req, res) => {
  const prefillSubject = typeof req.query.subject === "string" ? req.query.subject.trim() : "";
  const prefillCourse = typeof req.query.course === "string" ? req.query.course.trim() : "";
  const prefillSemester = typeof req.query.semester === "string" ? req.query.semester.trim() : "";

  res.render("requests/new", {
    pageTitle: "Request Notes from Classmates | SVVV_Notes",
    metaDescription: "Ask fellow SVVV students for study notes, syllabus units, lecture summaries, or PYQs.",
    prefillSubject,
    prefillCourse,
    prefillSemester,
  });
};

exports.create = async (req, res, next) => {
  try {
    const data = req.body.request || {};
    const title = typeof data.title === "string" ? data.title.trim().slice(0, 150) : "";
    const subject = typeof data.subject === "string" ? data.subject.trim().slice(0, 100) : "";
    const course = typeof data.course === "string" ? data.course.trim() : "";
    const semester = typeof data.semester === "string" ? data.semester.trim() : "";
    const description = typeof data.description === "string" ? data.description.trim().slice(0, 2000) : "";

    if (!title || !subject || !course || !semester) {
      req.flash("error", "Please fill in all required fields (Topic Title, Subject, Course, and Semester).");
      return res.redirect("/requests/new");
    }

    const noteRequest = new NoteRequest({
      title,
      subject,
      course,
      semester,
      description,
      requestedBy: req.user._id,
      status: "Open",
    });

    await noteRequest.save();
    cache.invalidate("requests:*");

    const confirmation = await sendNoteRequestCreatedEmail(
      req.user.email,
      req.user.fullName || req.user.username || "Student",
      noteRequest,
    );
    if (!confirmation.success) {
      console.error("[Request confirmation] Email could not be sent:", confirmation.error);
    }

    // Trigger community email broadcast asynchronously in background
    if (data.notifyClassmates === "yes") {
      broadcastNoteRequest(noteRequest, req.user).catch((err) => {
        console.error("[Broadcast Error in controller]:", err.message);
      });
    }

    req.flash(
      "success",
      confirmation.success
        ? "Your note request is live! We emailed you a confirmation."
        : "Your note request is live, but we could not send your confirmation email."
    );
    res.redirect(`/requests/${noteRequest._id}`);
  } catch (error) {
    if (error.name === "ValidationError") {
      req.flash("error", error.message);
      return res.redirect("/requests/new");
    }
    next(error);
  }
};

// Use the same eligibility rules for suggestions and for the final confirmation.
async function relatedNoteFilter(request) {
  const escapedSubject = request.subject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matchingSubjects = await Subject.find({
    name: { $regex: escapedSubject, $options: "i" },
  })
    .select("_id")
    .lean();
  const matchingSubjectIds = matchingSubjects.map((s) => s._id);
  return {
    status: "approved",
    $or: [
      { subject: { $in: matchingSubjectIds } },
      { course: request.course, semester: request.semester },
    ],
  };
}

exports.show = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      req.flash("error", "Note request not found.");
      return res.redirect("/requests");
    }

    const request = await NoteRequest.findById(id)
      .populate("requestedBy", "username fullName avatar email createdAt")
      .populate({ path: "fulfilledWith", select: "title", match: { status: "approved" } })
      .lean();

    if (!request) {
      req.flash("error", "That note request no longer exists.");
      return res.redirect("/requests");
    }

    const relatedNotes = await Note.find(await relatedNoteFilter(request))
      .sort({ createdAt: -1, _id: -1 })
      .select("title description course semester createdAt downloadCount isVerified subject uploadedBy fileUrl")
      .populate("uploadedBy", "username fullName isAdmin avatar")
      .populate("subject", "name")
      .limit(4)
      .lean();

    res.render("requests/show", {
      pageTitle: `Request: ${request.title} | SVVV_Notes`,
      metaDescription: `Student request for ${request.subject} (${request.course} Sem ${request.semester}) on SVVV_Notes.`,
      request,
      relatedNotes,
      previewId: typeof req.query.useNote === "string" ? req.query.useNote : "",
    });
  } catch (error) {
    next(error);
  }
};

exports.fulfill = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      req.flash("error", "Note request not found.");
      return res.redirect("/requests");
    }

    const request = await NoteRequest.findById(id);
    if (!request) {
      req.flash("error", "Note request not found.");
      return res.redirect("/requests");
    }

    const isOwner = req.user && request.requestedBy.equals(req.user._id);
    const isAdmin = req.user && req.user.isAdmin;

    if (!isOwner && !isAdmin) {
      req.flash("error", "You do not have permission to change this request status.");
      return res.redirect(`/requests/${id}`);
    }

    if (Object.hasOwn(req.body, "noteId")) {
      const note = request.status === "Open" && mongoose.isObjectIdOrHexString(req.body.noteId)
        ? await Note.findOne({ _id: req.body.noteId, ...await relatedNoteFilter(request) })
        : null;
      const linked = note && await fulfillWithApprovedNote(id, note);
      if (linked) req.flash("success", "Request fulfilled with the approved note.");
      else req.flash("error", "The request is no longer open or the note is unavailable.");
      return res.redirect(`/requests/${id}`);
    }

    // Manual resolution has no PDF. Never retain an earlier link on reopen.
    const status = request.status === "Fulfilled" ? "Open" : "Fulfilled";
    const updated = await NoteRequest.findOneAndUpdate(
      { _id: id, status: request.status },
      { $set: { status }, $unset: { fulfilledWith: 1 } },
    );
    if (updated) {
      cache.invalidate("requests:*");
      req.flash("success", `Request status updated to "${status}".`);
    } else {
      req.flash("error", "Request changed. Refresh and try again.");
    }

    res.redirect(`/requests/${request._id}`);
  } catch (error) {
    next(error);
  }
};

exports.destroy = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      req.flash("error", "Note request not found.");
      return res.redirect("/requests");
    }

    const request = await NoteRequest.findById(id);
    if (!request) {
      req.flash("error", "Note request not found.");
      return res.redirect("/requests");
    }

    const isOwner = req.user && request.requestedBy.equals(req.user._id);
    const isAdmin = req.user && req.user.isAdmin;

    if (!isOwner && !isAdmin) {
      req.flash("error", "You can only delete your own note requests.");
      return res.redirect(`/requests/${id}`);
    }

    await request.deleteOne();
    cache.invalidate("requests:*");
    req.flash("success", "Note request deleted.");
    res.redirect("/requests");
  } catch (error) {
    next(error);
  }
};
