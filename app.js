require("dotenv").config();


const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const passport = require("passport");
const methodOverride = require("method-override");
const flash = require("connect-flash");
const ejsMate = require("ejs-mate");
const helmet = require("helmet");
const compression = require("compression");
const rateLimit = require("express-rate-limit");
const cache = require("./utils/cache");
const { getBaseUrl: emailBaseUrl, broadcastFeatureUpdate } = require("./utils/emailService");
const announcement = require("./config/announcement.json");
let releaseEmailStatus = "no-announcement";

if (process.env.NODE_ENV !== "production") {
  try {
    const dns = require("dns");
    dns.setServers(["1.1.1.1", "8.8.8.8"]);
  } catch (e) {
    console.warn("Could not set custom DNS servers for development:", e.message);
  }
}

const User = require("./models/user");
const notesRoutes = require("./routes/notes");
const requestRoutes = require("./routes/requests");
const chatRoutes = require("./routes/chats");
const userRoutes = require("./routes/users");
const adminRoutes = require("./routes/admin");

const app = express();

app.use(helmet({ contentSecurityPolicy: false }));
// Enable HTTP compression (gzip/deflate) to drastically reduce transfer payloads
app.use(compression());

// Per-route rate limiting is applied in routes/users.js (loginLimiter, registerLimiter).
// Required for secure cookies when a host terminates HTTPS before Express.
if (process.env.NODE_ENV === "production" || process.env.RENDER === "true") {
  app.set("trust proxy", 1);
}

app.engine("ejs", ejsMate);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride("_method"));

// Configure static assets with caching headers for production
const staticOptions = {
  maxAge: process.env.NODE_ENV === "production" ? "7d" : 0,
  etag: true,
};
app.use(express.static(path.join(__dirname, "public"), staticOptions));
// Serve locally stored PDFs when Cloudinary credentials are not configured.
app.use("/uploads", express.static(path.join(__dirname, "public", "uploads"), staticOptions));

const sessionSecret =
  process.env.SESSION_SECRET ||
  (process.env.NODE_ENV === "production"
    ? undefined
    : "svvv-notes-dev-fallback-session-secret-key");

if (!sessionSecret) {
  throw new Error(
    "SESSION_SECRET is required in production. Add a strong SESSION_SECRET to your environment variables.",
  );
}

app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    // Atlas-backed sessions survive a Render/Railway process restart.
    // touchAfter: 24 * 3600 prevents writing session to MongoDB on every single request unless modified.
    store: process.env.MONGODB_URI
      ? MongoStore.create({
          mongoUrl: process.env.MONGODB_URI,
          collectionName: "sessions",
          touchAfter: 24 * 3600,
          ttl: 14 * 24 * 60 * 60,
        })
      : undefined,
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 7,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
    },
  }),
);

app.use(flash());
app.use(passport.initialize());
app.use(passport.session());

// Load Passport strategies & session serialization
require("./config/passport");

function escapeXml(unsafe) {
  if (typeof unsafe !== "string") return "";
  return unsafe.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      case '"':
        return "&quot;";
      default:
        return c;
    }
  });
}

function getBaseUrl(req) {
  if (process.env.BASE_URL || process.env.SITE_URL || process.env.NODE_ENV === "production") {
    return emailBaseUrl();
  }
  const forwardedProto = req.get("x-forwarded-proto");
  const host = req.get("x-forwarded-host") || req.get("host") || "svvv-notes.onrender.com";
  const protocol = forwardedProto || (process.env.NODE_ENV === "production" ? "https" : req.protocol || "https");
  return `${protocol}://${host}`.replace(/\/+$/, "");
}

app.use((req, res, next) => {
  res.locals.currentUser = req.user;
  // Reading an empty flash queue would create one and save a new guest session.
  const hasFlash = Boolean(req.session?.flash);
  res.locals.success = hasFlash ? req.flash("success") : [];
  res.locals.error = hasFlash ? req.flash("error") : [];
  res.locals.pageTitle = "SVVV_Notes | Study smarter, together";
  const siteUrl = getBaseUrl(req);
  res.locals.siteUrl = siteUrl;
  // Shared template values: authentication, feedback toasts, and SEO canonical URLs.
  res.locals.canonical = `${siteUrl}${req.path === "/" ? "" : req.path}`;
  next();
});

app.use("/", userRoutes);
app.use("/notes", notesRoutes);
app.use("/requests", requestRoutes);
app.use("/chats", chatRoutes);
app.use("/admin", adminRoutes);

app.get("/", async (req, res, next) => {
  try {
    const Note = require("./models/note");
    const Subject = require("./models/subject");

    // Fetch homepage content with sub-millisecond in-memory caching and automatic invalidation
    const homeData = await cache.wrap("home:data", 300, async () => {
      // Parallel execution of latest approved notes and popular subjects aggregation with lookup
      const [latestNotes, activeSubjectsAgg] = await Promise.all([
        Note.find({ status: "approved" })
          .select("title description course semester createdAt downloadCount isVerified subject uploadedBy")
          .populate("uploadedBy", "fullName username isAdmin avatar")
          .populate("subject", "name")
          .sort({ createdAt: -1 })
          .limit(3)
          .lean(),
        Note.aggregate([
          { $match: { status: "approved" } },
          { $group: { _id: "$subject", count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 12 },
          {
            $lookup: {
              from: "subjects",
              localField: "_id",
              foreignField: "_id",
              as: "subj",
            },
          },
          { $unwind: "$subj" },
          { $project: { _id: "$subj._id", name: "$subj.name", count: 1 } },
        ]),
      ]);

      let activeSubjects = activeSubjectsAgg || [];

      // Fallback 1: If no subjects have approved notes yet, show available database subjects
      if (activeSubjects.length === 0) {
        activeSubjects = await Subject.find({}).select("name").sort({ name: 1 }).limit(12).lean();
      }

      // Fallback 2: If database is completely empty/unseeded, provide fallback subject list
      if (activeSubjects.length === 0) {
        const defaultNames = [
          "Data Structures",
          "Operating Systems",
          "DBMS",
          "Computer Networks",
          "Software Engineering",
          "Web Development",
          "Java",
          "Python",
        ];
        activeSubjects = defaultNames.map((name) => ({
          _id: null,
          name: name,
        }));
      }

      return { latestNotes, activeSubjects };
    });

    res.render("home", {
      pageTitle: "SVVV_Notes | Study smarter, together",
      metaDescription:
        "Your ultimate hub for SVVV study materials, lecture Notes, semester-wise syllabus, and previous year papers (PYQs). Upload notes and learn together on SVVV_Notes.",
      latestNotes: homeData.latestNotes,
      activeSubjects: homeData.activeSubjects,
    });
  } catch (error) {
    next(error);
  }
});

app.get("/about", (req, res) =>
  res.render("about", {
    pageTitle: "About Us | SVVV_Notes",
    metaDescription: "Learn more about SVVV_Notes, an independent peer-to-peer study platform built by students for Shri Vaishnav Vidyapeeth Vishwavidyalaya CSE learners.",
  }),
);

app.get("/contact", (req, res) =>
  res.render("contact", {
    pageTitle: "Contact Us | SVVV_Notes",
    metaDescription: "Have questions, feedback, or suggestions for SVVV_Notes? Get in touch with our student team.",
  }),
);

app.get("/robots.txt", (req, res) => {
  const baseUrl = getBaseUrl(req);
  res.set("Content-Type", "text/plain; charset=utf-8");
  res.set("Cache-Control", "public, max-age=86400");
  res.send(
    `User-agent: *
Allow: /
Allow: /css/
Allow: /js/
Allow: /images/
Allow: /favicon.ico
Allow: /favicon.png
Allow: /favicon-48x48.png
Allow: /favicon-32x32.png
Allow: /favicon-16x16.png
Allow: /logo.png
Allow: /logo-icon.svg
Allow: /apple-touch-icon.png
Allow: /site.webmanifest
Disallow: /admin/
Disallow: /reset-password/
Disallow: /verify-otp

Sitemap: ${baseUrl}/sitemap.xml
`
  );
});

app.get("/sitemap.xml", async (req, res) => {
  const baseUrl = getBaseUrl(req);
  try {
    const Note = require("./models/note");
    const User = require("./models/user");

    const xml = await cache.wrap("sitemap:xml", 1800, async () => {
      // Fetch only approved notes and active note uploaders for sitemap
      const notesPromise = Note.find({ status: "approved" }, "_id title updatedAt createdAt").sort({ updatedAt: -1 }).lean().catch(() => []);
      const activeUserIdsPromise = Note.distinct("uploadedBy", { status: "approved" }).catch(() => []);

      const [notes, activeUserIds] = await Promise.all([notesPromise, activeUserIdsPromise]);

      let users = [];
      if (activeUserIds && activeUserIds.length > 0) {
        users = await User.find({ _id: { $in: activeUserIds } }, "_id username fullName updatedAt createdAt").lean().catch(() => []);
      }

      const now = new Date().toISOString();

      // Static core pages
      const staticPages = [
        { loc: `${baseUrl}/`, changefreq: "daily", priority: "1.0", lastmod: now, imageTitle: "SVVV_Notes Official Home" },
        { loc: `${baseUrl}/notes`, changefreq: "daily", priority: "0.9", lastmod: now, imageTitle: "SVVV_Notes Study Library" },
        { loc: `${baseUrl}/requests`, changefreq: "daily", priority: "0.8", lastmod: now, imageTitle: "SVVV_Notes Study Requests" },
        { loc: `${baseUrl}/about`, changefreq: "monthly", priority: "0.6", imageTitle: "About SVVV_Notes" },
        { loc: `${baseUrl}/contact`, changefreq: "monthly", priority: "0.6", imageTitle: "Contact SVVV_Notes" },
      ];

      // Dynamic individual note pages
      const notePages = (notes || []).map((note) => {
        const modDate = note.updatedAt || note.createdAt;
        return {
          loc: `${baseUrl}/notes/${note._id}`,
          changefreq: "weekly",
          priority: "0.8",
          lastmod: modDate ? new Date(modDate).toISOString() : undefined,
          imageTitle: note.title ? `${note.title} - SVVV_Notes` : "SVVV Study Note",
        };
      });

      // Dynamic public author profile pages
      const userPages = (users || []).map((user) => {
        const modDate = user.updatedAt || user.createdAt;
        return {
          loc: `${baseUrl}/users/${user._id}`,
          changefreq: "weekly",
          priority: "0.5",
          lastmod: modDate ? new Date(modDate).toISOString() : undefined,
          imageTitle: `${user.fullName || user.username || 'Student'} Profile - SVVV_Notes`,
        };
      });

      const allPages = [...staticPages, ...notePages, ...userPages];

      let generatedXml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
      generatedXml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`;

      for (const page of allPages) {
        generatedXml += `  <url>\n`;
        generatedXml += `    <loc>${escapeXml(page.loc)}</loc>\n`;
        if (page.lastmod) {
          generatedXml += `    <lastmod>${page.lastmod}</lastmod>\n`;
        }
        if (page.changefreq) {
          generatedXml += `    <changefreq>${page.changefreq}</changefreq>\n`;
        }
        if (page.priority) {
          generatedXml += `    <priority>${page.priority}</priority>\n`;
        }
        generatedXml += `    <image:image>\n`;
        generatedXml += `      <image:loc>${escapeXml(baseUrl)}/images/logo.png</image:loc>\n`;
        generatedXml += `      <image:title>${escapeXml(page.imageTitle || "SVVV_Notes")}</image:title>\n`;
        generatedXml += `      <image:caption>SVVV_Notes student study notes platform</image:caption>\n`;
        generatedXml += `    </image:image>\n`;
        generatedXml += `  </url>\n`;
      }

      generatedXml += `</urlset>\n`;
      return generatedXml;
    });

    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("X-Robots-Tag", "all");
    res.set("Cache-Control", "public, max-age=1800, s-maxage=3600");
    return res.status(200).send(xml);
  } catch (error) {
    console.error("Failed to generate dynamic sitemap:", error);
    // Fail-safe XML response to guarantee Google Search Console never receives a 500 error
    const fallbackXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n  <url>\n    <loc>${escapeXml(baseUrl)}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n    <image:image>\n      <image:loc>${escapeXml(baseUrl)}/images/logo.png</image:loc>\n      <image:title>SVVV_Notes</image:title>\n    </image:image>\n  </url>\n  <url>\n    <loc>${escapeXml(baseUrl)}/notes</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n    <image:image>\n      <image:loc>${escapeXml(baseUrl)}/images/logo.png</image:loc>\n      <image:title>SVVV_Notes Browse</image:title>\n    </image:image>\n  </url>\n  <url>\n    <loc>${escapeXml(baseUrl)}/about</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>\n  <url>\n    <loc>${escapeXml(baseUrl)}/contact</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>\n</urlset>\n`;
    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("X-Robots-Tag", "all");
    return res.status(200).send(fallbackXml);
  }
});
app.get("/health", (req, res) => {
  if (process.env.RENDER_GIT_COMMIT) {
    res.set("X-Deploy-Commit", process.env.RENDER_GIT_COMMIT);
    res.set("X-Release-Email-Status", releaseEmailStatus);
  }
  res.status(200).send("SVVV Notes is running");
});

app.all("*", (req, res) =>
  res.status(404).render("error", {
    pageTitle: "Page not found | SVVV_Notes",
    metaDescription: "The page you are looking for has moved or does not exist on SVVV_Notes.",
    status: 404,
    message: "The page you are looking for has moved or does not exist.",
  }),
);

app.use((err, req, res, next) => {
  console.error(err);
  let status = err.status || 500;
  let message = err.message || "Please try again in a moment.";

  if (err.name === "CastError") {
    status = 404;
    message = "The requested resource could not be found.";
  } else if (err.name === "ValidationError") {
    status = 400;
  }

  if (process.env.NODE_ENV === "production" && status === 500) {
    message = "An unexpected error occurred. Please try again in a moment.";
  }

  res.status(status).render("error", {
    pageTitle: `${status === 404 ? "Not Found" : "Error"} | SVVV_Notes`,
    metaDescription: "An error occurred while processing your request on SVVV_Notes.",
    status,
    message,
  });
});

const port = process.env.PORT || 3000;

if (!process.env.MONGODB_URI) {
  throw new Error(
    "MONGODB_URI is required. Add your MongoDB Atlas connection string to .env.",
  );
}

mongoose.set("strictQuery", false);

async function main() {
  const isAtlasConnection = process.env.MONGODB_URI?.startsWith("mongodb+srv://");

  await mongoose.connect(process.env.MONGODB_URI, {
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    family: 4,
    tls: isAtlasConnection,
  });

  // ── One-time migration: mark all pre-existing notes as approved ───────────
  // Existing notes that were visible before the moderation system was added
  // are trusted and should remain publicly visible.
  // New notes uploaded after this deployment will default to "pending".
  try {
    const Note = require("./models/note");
    const migrationResult = await Note.updateMany(
      { status: { $exists: false } },
      { $set: { status: "approved", isVerified: true } }
    );
    if (migrationResult.modifiedCount > 0) {
      console.log(`[Migration] Migrated ${migrationResult.modifiedCount} existing notes to status='approved'.`);
    }
  } catch (migrationErr) {
    console.error("[Migration] Failed to migrate note statuses:", migrationErr.message);
  }

  app.listen(port, () => {
    console.log(`SVVV_Notes running at http://localhost:${port}`);
    // Ordinary commits never notify students. Publish only reviewed release notes.
    if (process.env.RENDER_GIT_COMMIT && announcement.title && announcement.message) {
      releaseEmailStatus = "sending";
      broadcastFeatureUpdate(announcement).then(result => {
        releaseEmailStatus = result.failedCount ? "review-needed" : "complete";
      }).catch(error => {
        releaseEmailStatus = "review-needed";
        console.error("[Feature announcement]", error.message);
      });
    }
  });
}

// Graceful shutdown handling
process.on("SIGINT", async () => {
  try {
    await mongoose.connection.close();
  } catch (e) {}
  process.exit(0);
});

process.on("SIGTERM", async () => {
  try {
    await mongoose.connection.close();
  } catch (e) {}
  process.exit(0);
});

main()
  .then(() => {
    console.log("Database connection established successfully!");
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error.message);
    if (
      error?.name === "MongoServerSelectionError" ||
      error?.code === "ECONNREFUSED" ||
      error?.code === "ENOTFOUND" ||
      error?.message?.includes("querySrv")
    ) {
      console.error("\nAtlas troubleshooting:");
      console.error("- Confirm the cluster is running and not paused in MongoDB Atlas.");
      console.error("- Add your current public IP address under Network Access in Atlas.");
      console.error("- Verify the username/password and database name in MONGODB_URI.");
      console.error("- Use the exact SRV connection string copied from Atlas.");
    }
    process.exit(1);
  });
