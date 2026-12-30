const urBackend = require('@urbackend/sdk').default || require('@urbackend/sdk');

function isOutboundEmailEnabled() {
  return (process.env.SVVV_OUTBOUND_EMAIL_ENABLED ?? 'true').trim().toLowerCase() === 'true';
}

const { broadcast, prepareUpdate } = require('./releaseEmails');
const productionSite = 'https://svvv-notes.onrender.com';

function siteLink(value) {
  const url = new URL(value || productionSite, productionSite);
  if (/^(www\.)?svvvnotes\.(bitbros\.in|bitproof\.com)$/i.test(url.hostname)) {
    return productionSite + url.pathname + url.search + url.hash;
  }
  return /^https?:$/.test(url.protocol) ? url.href : productionSite;
}

function getBaseUrl() {
  return siteLink(process.env.BASE_URL || process.env.SITE_URL).replace(/\/+$/, '');
}

/**
 * Get verified sender email address
 */
function getSenderAddress() {
  const senderEmail = process.env.SENDER_EMAIL?.trim() || 'connect@svvvnotes.bitbros.in';
  return `SVVV Notes <${senderEmail}>`;
}

/**
 * Get urBackend client instance with Secret Key (sk_live_...)
 * @returns {object|null}
 */
function getUrBackendClient() {
  const apiKey = (
    process.env.URBACKEND_SECRET_KEY ||
    process.env.URBACKEND_API_KEY ||
    process.env.URBACKEND_KEY ||
    ''
  ).trim();

  if (!apiKey || apiKey.startsWith('your_') || apiKey === 'YOUR_API_KEY') {
    return null;
  }

  // The legacy SDK default (api.ub.bitbros.in) currently has a broken TLS
  // certificate. Keep this override in code so production works even when the
  // environment variable has not yet been added to the hosting dashboard.
  const baseUrl = process.env.URBACKEND_BASE_URL?.trim() || 'https://api.urbackend.in';

  return urBackend({
    apiKey,
    ...(baseUrl ? { baseUrl } : {}),
  });
}

const { renderMail } = require('./mailTemplate');

/**
 * Core transactional email sender using urBackend SDK Mail module.
 *
 * Supports two payload modes:
 * 1. Direct Mode: { to, subject, html, text }
 * 2. Template Mode: { to, templateName | templateId, variables }
 *
 * Safely handles errors without crashing the Express server.
 *
 * @param {Object} options
 * @param {string|string[]} options.to - Recipient email address(es)
 * @param {string} [options.subject] - Email subject line (required in direct mode)
 * @param {string} [options.html] - HTML body content
 * @param {string} [options.text] - Plain text fallback content
 * @param {string} [options.templateName] - Template key or name
 * @param {string} [options.templateId] - Template ObjectId (24 hex characters)
 * @param {Record<string, unknown>} [options.variables] - Variables for template rendering ({{placeholder}} syntax)
 * @returns {Promise<{success: boolean, id?: string|null, provider?: string, monthlyUsage?: number, monthlyLimit?: number, error?: any}>}
 */
async function sendEmail(options) {
  if (!isOutboundEmailEnabled()) {
    return { success: false, paused: true, error: 'SVVV Notes outbound email is paused.' };
  }
  const { to, subject, html, text, templateName, templateId, variables } = options || {};

  const apiKey = (
    process.env.URBACKEND_SECRET_KEY ||
    process.env.URBACKEND_API_KEY ||
    process.env.URBACKEND_KEY ||
    ''
  ).trim();

  if (!apiKey || apiKey.startsWith('your_') || apiKey === 'YOUR_API_KEY') {
    const warnMsg =
      '[urBackend Mail] Secret Key is missing or not configured. Set URBACKEND_SECRET_KEY (or URBACKEND_API_KEY) in .env (https://urbackend.bitbros.in/dashboard).';
    console.warn(warnMsg);
    return { success: false, error: warnMsg };
  }

  if (!to || (typeof to !== 'string' && !Array.isArray(to)) || (typeof to === 'string' && !to.includes('@'))) {
    const errorMsg = `[urBackend Mail] Invalid recipient email address provided: "${to}"`;
    console.error(errorMsg);
    return { success: false, error: errorMsg };
  }

  try {
    const client = getUrBackendClient();
    if (!client || !client.mail) {
      const initErr = '[urBackend Mail] Failed to initialize urBackend SDK client.';
      console.error(initErr);
      return { success: false, error: initErr };
    }

    const payload = {
      to: typeof to === 'string' ? to.trim().toLowerCase() : to,
      from: getSenderAddress(),
    };

    // Determine whether to send in Template Mode or Direct Mode
    if (templateName) {
      payload.templateName = templateName;
      if (variables && typeof variables === 'object') {
        payload.variables = variables;
      }
    } else if (templateId) {
      payload.templateId = templateId;
      if (variables && typeof variables === 'object') {
        payload.variables = variables;
      }
    } else {
      payload.subject = subject || 'SVVV Notes Notification';
      if (html) payload.html = html;
      if (text) payload.text = text;
      // Fallback if neither html nor text provided
      if (!html && !text) {
        payload.text = subject || 'SVVV Notes Notification';
      }
    }

    const response = await client.mail.send(payload);

    const messageId = response?.id || null;
    const provider = response?.provider || 'default';
    console.log(
      `[urBackend Mail Success] Provider accepted message for: ${Array.isArray(to) ? to.join(', ') : to} (ID: ${messageId || 'N/A'}, Provider: ${provider})`
    );

    return {
      success: true,
      id: messageId,
      provider: response?.provider,
      monthlyUsage: response?.monthlyUsage,
      monthlyLimit: response?.monthlyLimit,
    };
  } catch (err) {
    const errMsg = err?.message || err;
    console.error(
      `[urBackend Mail Error] Failed to send email to ${Array.isArray(to) ? to.join(', ') : to}:`,
      errMsg
    );
    return { success: false, error: errMsg };
  }
}

function notify(to, subject, content) {
  return sendEmail({
    to,
    subject: subject.replace(/[\r\n]+/g, ' '),
    ...renderMail(content),
  });
}

async function sendOTPEmail(to, otp, name) {
  // Keep compatibility with callers passing (email, name, code).
  if (!/^\d{4,8}$/.test(String(otp).trim()) && /^\d{4,8}$/.test(String(name).trim())) {
    [otp, name] = [name, otp];
  }
  return notify(to, 'Your SVVV Notes verification code', {
    title: 'Verify your email address',
    name,
    message: 'Enter this code in SVVV Notes to verify your email. It expires in 10 minutes.',
    code: String(otp).trim(),
    footer: 'Never share this code. If you didn’t request it, you can ignore this email.',
  });
}

async function sendPasswordResetEmail(to, resetUrlOrToken, name) {
  const url = /^https?:\/\//i.test(resetUrlOrToken)
    ? siteLink(resetUrlOrToken) : getBaseUrl() + '/reset-password/' + resetUrlOrToken;
  return notify(to, 'Reset your SVVV Notes password', {
    title: 'Reset your password',
    name,
    message: 'We received a request to reset your SVVV Notes password. Use the button below within 60 minutes to choose a new one.',
    buttonText: 'Reset password',
    buttonUrl: url,
    footer: 'If you didn’t request this, you can ignore this email. Your password hasn’t changed.',
  });
}

async function sendWelcomeEmail(to, name) {
  return notify(to, 'Welcome to SVVV Notes', {
    title: 'Your account is ready',
    name,
    message: 'Your email is verified. Browse notes by course and semester, or ask classmates for a topic you can’t find.',
    buttonText: 'Browse notes',
    buttonUrl: getBaseUrl() + '/notes',
  });
}

function requestDetails(request) {
  return [
    { label: 'Topic', value: request.title },
    { label: 'Subject', value: request.subject },
    { label: 'Course', value: request.course },
    { label: 'Semester', value: request.semester },
  ];
}

async function sendNoteRequestBroadcastEmail(to, name, request, requester) {
  const params = new URLSearchParams({
    subject: request.subject || '', course: request.course || '',
    semester: request.semester || '', requestId: String(request._id),
  });
  return notify(to, `Notes requested for ${request.subject}`, {
    title: 'Can you share your notes?',
    name,
    message: `${requester?.fullName || requester?.username || 'A classmate'} is looking for study material. If you have notes on this topic, you can share them for review.`,
    details: [...requestDetails(request), { label: 'Details', value: request.description }],
    buttonText: 'Share notes',
    buttonUrl: `${getBaseUrl()}/notes/new?${params}`,
    secondary: { label: 'View request', url: `${getBaseUrl()}/requests/${request._id}` },
  });
}

/**
 * Broadcasts a note request to all registered users asynchronously in background batches.
 * Safe non-blocking execution: does not throw errors or hold back HTTP response.
 *
 * @param {object} noteRequest - The saved note request document
 * @param {object} requester - The user creating the request
 * @returns {Promise<{totalRecipients: number, sentCount: number}>}
 */
async function broadcastNoteRequest(noteRequest, requester) {
  if (!isOutboundEmailEnabled()) return { totalRecipients: 0, sentCount: 0, paused: true };
  try {
    const User = require("../models/user");
    
    // Automatically find ALL registered users in the database (excluding the requester)
    const requesterId = requester?._id ? requester._id.toString() : null;
    const query = {
      email: { $exists: true, $ne: null, $ne: "" },
    };
    if (requesterId) {
      query._id = { $ne: requester._id };
    }

    const users = await User.find(query, "email username fullName").lean();
    if (!users || users.length === 0) {
      console.log("[Note Request Broadcast] No other registered users found in database to notify.");
      return { totalRecipients: 0, sentCount: 0 };
    }

    console.log(
      `[Note Request Broadcast] Automatically broadcasting note request "${noteRequest.title}" (${noteRequest.subject}) to ALL ${users.length} registered SVVV Notes users...`
    );

    // Process in batches of 5 to respect mail provider rate limits and ensure fast delivery
    const BATCH_SIZE = 5;
    let sentCount = 0;

    for (let i = 0; i < users.length; i += BATCH_SIZE) {
      const batch = users.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(
        batch.map(async (user) => {
          if (!user.email || typeof user.email !== "string" || !user.email.includes("@")) return;
          const res = await sendNoteRequestBroadcastEmail(
            user.email.trim(),
            user.fullName || user.username || "Student",
            noteRequest,
            requester
          );
          if (res?.success) sentCount++;
        })
      );
    }

    console.log(
      `[Note Request Broadcast Complete] Successfully delivered note request notifications to ${sentCount}/${users.length} registered students.`
    );
    return { totalRecipients: users.length, sentCount };
  } catch (err) {
    console.error("[Note Request Broadcast Error] Failed to broadcast note request:", err.message || err);
    return { totalRecipients: 0, sentCount: 0, error: err.message };
  }
}

async function sendAccountActivityEmail(to, name, activity, context = {}) {
  const login = activity === 'login';
  const welcome = login && context.firstSignIn;
  const time = new Date(context.occurredAt || Date.now()).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
  }) + ' IST';
  const subject = welcome ? 'Welcome to SVVV Notes — your first sign-in'
    : login ? 'New sign-in to your SVVV Notes account' : 'You signed out of SVVV Notes';
  return notify(to, subject, {
    title: welcome ? 'Welcome to SVVV Notes' : login ? 'New sign-in to your account' : 'You signed out',
    name,
    message: welcome ? 'Your account is ready. You signed in with Google for the first time.'
      : login ? 'We noticed a new sign-in to your SVVV Notes account. If this was you, no action is needed.'
        : 'You signed out of SVVV Notes on this device.',
    details: [
      { label: 'Time', value: time },
      { label: 'Sign-in method', value: context.method },
      { label: 'IP address', value: context.ip },
    ],
    buttonText: login ? 'Open SVVV Notes' : 'Sign in again',
    buttonUrl: getBaseUrl() + (login ? '/notes' : '/login'),
    footer: login ? 'Don’t recognize this sign-in? Change your password immediately. Never share your password or verification code.' : '',
  });
}

async function sendNoteRequestCreatedEmail(to, name, request) {
  return notify(to, `Your note request is live: ${request.title}`, {
    title: 'Your request is live',
    name,
    message: 'Classmates can now share notes for your request. New uploads go through review before you can read them.',
    details: requestDetails(request),
    buttonText: 'View request',
    buttonUrl: `${getBaseUrl()}/requests/${request._id}`,
  });
}

async function sendNoteRequestFulfilledEmail(to, name, request, note, fulfilledBy) {
  return notify(to, `Notes are ready for ${request.subject}`, {
    title: 'Your requested notes are ready',
    name,
    message: `${fulfilledBy?.fullName || fulfilledBy?.username || 'A classmate'} shared notes that match your request. You can now read or download them.`,
    details: [
      { label: 'Your request', value: request.title },
      { label: 'Note', value: note?.title },
      { label: 'Subject', value: request.subject },
    ],
    buttonText: note?._id ? 'View notes' : 'View request',
    buttonUrl: note?._id ? `${getBaseUrl()}/notes/${note._id}` : `${getBaseUrl()}/requests/${request._id}`,
  });
}

async function sendNoteUploadConfirmationEmail(to, name, note, linkedRequest) {
  return notify(to, `Upload received: ${note.title}`, {
    title: 'Your note is under review',
    name,
    message: linkedRequest
      ? 'We received your upload. If the request is still open when an admin approves your note, we’ll link it to the request.'
      : 'We received your upload. An admin will review it before it appears in the library.',
    details: [{ label: 'Note', value: note.title }, { label: 'Request', value: linkedRequest?.title }],
    buttonText: 'View upload',
    buttonUrl: `${getBaseUrl()}/notes/${note._id}`,
  });
}

async function sendNoteModerationEmail(to, name, note) {
  const approved = note.status === 'approved';
  const title = approved ? 'Your note was approved' : 'Your note was not approved';
  return notify(to, `${title}: ${note.title}`, {
    title,
    name,
    message: approved ? 'Your note is now available in the library. Thank you for sharing it with your classmates.'
      : 'You can edit your note and submit it again for review.',
    details: [
      { label: 'Note', value: note.title },
      { label: 'Reason', value: approved ? null : note.rejectionReason },
    ],
    buttonText: approved ? 'View your note' : 'Edit your note',
    buttonUrl: `${getBaseUrl()}/notes/${note._id}${approved ? '' : '/edit'}`,
  });
}

async function sendFeatureUpdateEmail(to, name, update) {
  const { title, points } = prepareUpdate(update);
  return notify(to, `SVVV Notes | ${title}`, {
    title,
    name,
    message: 'Here’s what you can do now.',
    points,
    buttonText: update.buttonText || 'Open SVVV Notes',
    buttonUrl: siteLink(update.url || getBaseUrl()),
  });
}

async function broadcastFeatureUpdate(update) {
  if (!isOutboundEmailEnabled()) throw new Error('SVVV Notes outbound email is paused.');
  if (!getUrBackendClient()) throw new Error('Email provider is not configured.');
  return broadcast(update, sendFeatureUpdateEmail);
}

module.exports = {
  isOutboundEmailEnabled,
  sendEmail,
  sendOTPEmail,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendNoteRequestBroadcastEmail,
  broadcastNoteRequest,
  sendAccountActivityEmail,
  sendNoteRequestCreatedEmail,
  sendNoteRequestFulfilledEmail,
  sendNoteUploadConfirmationEmail,
  sendNoteModerationEmail,
  sendFeatureUpdateEmail,
  broadcastFeatureUpdate,
  getBaseUrl,
  getSenderAddress,
  getUrBackendClient,
};
