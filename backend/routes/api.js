/**
 * Adhyayan REST API
 *
 * Authentication : Supabase access token (Authorization: Bearer <jwt>), verified server-side.
 * Authorization  : admin role is read from public.profiles with the service-role client.
 * Responses      : { ok: true, ... } on success, { ok: false, error } on failure.
 */

const express = require("express");
const multer = require("multer");
const path = require("path");
const rateLimit = require("express-rate-limit");

const config = require("../config");
const supabase = require("../lib/supabaseAdmin");
const email = require("../services/emailService");

const router = express.Router();

const STATUSES = ["open", "in-progress", "ready", "completed"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const fail = (res, status, message) => res.status(status).json({ ok: false, error: message });

const str = (v) => (typeof v === "string" ? v.trim() : "");

function limiter(max, windowMinutes, message) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { ok: false, error: message },
  });
}

const generalLimiter = limiter(300, 15, "Too many requests. Please try again later.");
const createRequestLimiter = limiter(20, 60, "Too many requests submitted. Please try again later.");
const contactLimiter = limiter(8, 60, "Too many messages sent. Please try again later.");
const adminWriteLimiter = limiter(120, 15, "Too many admin operations. Please slow down.");

router.use(generalLimiter);

function requireSupabase(req, res, next) {
  if (!supabase) {
    console.error("Supabase is not configured:", config.problems().join(" "));
    return fail(res, 503, "The service is temporarily unavailable.");
  }
  next();
}

function isAuthOutage(error) {
  return !error.status || error.status >= 500 || error.name === "AuthRetryableFetchError";
}

async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return fail(res, 401, "Authentication required.");

    const { data, error } = await supabase.auth.getUser(token);
    if (error) {
      if (isAuthOutage(error)) return fail(res, 503, "Authentication service unavailable. Please try again.");
      return fail(res, 401, "Your session is invalid or has expired. Please log in again.");
    }
    if (!data || !data.user) return fail(res, 401, "Your session is invalid or has expired. Please log in again.");

    req.user = data.user;
    next();
  } catch (err) {
    console.error("requireAuth error:", err);
    return fail(res, 503, "Authentication service unavailable. Please try again.");
  }
}

async function requireAdmin(req, res, next) {
  try {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", req.user.id)
      .maybeSingle();

    if (error) {
      console.error("requireAdmin profile lookup failed:", error.message);
      return fail(res, 503, "Could not verify permissions. Please try again.");
    }
    if (!profile || profile.role !== "admin") return fail(res, 403, "Admin access required.");
    next();
  } catch (err) {
    console.error("requireAdmin error:", err);
    return fail(res, 503, "Could not verify permissions. Please try again.");
  }
}

function validateId(req, res, next) {
  if (!UUID_RE.test(req.params.id || "")) return fail(res, 400, "Invalid request id.");
  next();
}

const isHttpUrl = (v) => /^https?:\/\/[^\s"'<>]{1,2000}$/i.test(v);
const STORAGE_REF_RE = /^storage:\/\/presentations\/[A-Za-z0-9._\-/]{1,300}$/;

function isValidDeliverable(value, requestId) {
  if (value === "" || value === null) return true; // clearing is allowed
  if (isHttpUrl(value)) return true;
  return STORAGE_REF_RE.test(value) && !value.includes("..") && value.startsWith(`storage://presentations/${requestId}/`);
}

/** Link placed in the "ready" e-mail: external links go straight; stored files go via the login-protected page. */
function readyEmailLink(deliverableUrl, requestId) {
  if (isHttpUrl(deliverableUrl) && !deliverableUrl.includes("/storage/v1/object/")) return deliverableUrl;
  return `${config.primaryFrontendUrl}/request-details.html?id=${encodeURIComponent(requestId)}`;
}

function dateOnly(d) {
  return d.toISOString().slice(0, 10);
}

function validateRequestBody(body) {
  const v = {
    teacherName: str(body.teacherName),
    className: str(body.className),
    board: str(body.board),
    subject: str(body.subject),
    topic: str(body.topic),
    language: str(body.language) || "English",
    neededBy: str(body.neededBy),
    preferredTime: str(body.preferredTime),
    duration: str(body.duration) || "20–30 minutes",
    delivery: str(body.delivery) || "Email",
    notes: str(body.notes),
  };

  const limits = [
    ["teacherName", "Name", 2, 120],
    ["className", "Class / grade", 1, 60],
    ["board", "Board", 1, 60],
    ["subject", "Subject", 1, 100],
    ["topic", "Topic", 3, 200],
    ["language", "Language", 1, 50],
    ["preferredTime", "Preferred time", 0, 60],
    ["duration", "Duration", 1, 60],
    ["delivery", "Delivery", 1, 40],
    ["notes", "Notes", 0, 2000],
  ];
  for (const [key, label, min, max] of limits) {
    const len = v[key].length;
    if (len < min) return { error: `${label} is required.` };
    if (len > max) return { error: `${label} must be at most ${max} characters.` };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.neededBy) || Number.isNaN(Date.parse(v.neededBy))) {
    return { error: "Please provide a valid date in YYYY-MM-DD format." };
  }
  // one day of slack so users in time zones ahead of UTC are not rejected
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if (v.neededBy < dateOnly(yesterday)) return { error: "The needed-by date cannot be in the past." };

  return { value: v };
}

// ---------------------------------------------------------------------------
// 1. Health
// ---------------------------------------------------------------------------
router.get("/health", async (req, res) => {
  const out = {
    ok: true,
    service: "Adhyayan API",
    time: new Date().toISOString(),
    supabaseConfigured: Boolean(supabase),
    smtpConfigured: config.smtpConfigured(),
    database: "unknown",
  };
  if (supabase) {
    try {
      const { error } = await supabase.from("profiles").select("id", { head: true, count: "exact" }).limit(1);
      out.database = error ? "error" : "ok";
    } catch (e) {
      out.database = "unreachable";
    }
  } else {
    out.database = "not-configured";
  }
  if (out.database !== "ok") out.ok = false;
  res.status(out.ok ? 200 : 503).json(out);
});

// ---------------------------------------------------------------------------
// 2. Submit a presentation request (teacher)
// ---------------------------------------------------------------------------
router.post("/requests", createRequestLimiter, requireSupabase, requireAuth, async (req, res) => {
  try {
    const { value, error: vErr } = validateRequestBody(req.body || {});
    if (vErr) return fail(res, 400, vErr);

    const userId = req.user.id;
    const teacherEmail = req.user.email; // always the verified account e-mail, never client input
    if (!teacherEmail) return fail(res, 400, "Your account has no e-mail address.");

    // Duplicate-submission guard (double clicks / retries)
    const since = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const { data: dup, error: dupErr } = await supabase
      .from("requests")
      .select("id")
      .eq("user_id", userId)
      .eq("topic", value.topic)
      .eq("subject", value.subject)
      .gte("created_at", since)
      .limit(1);
    if (dupErr) {
      console.error("Duplicate check failed:", dupErr.message);
      return fail(res, 503, "Could not save your request right now. Please try again.");
    }
    if (dup && dup.length) {
      return res.status(409).json({
        ok: false,
        error: "This request was already submitted a moment ago.",
        id: dup[0].id,
      });
    }

    const { data, error } = await supabase
      .from("requests")
      .insert([{
        user_id: userId,
        teacher_name: value.teacherName,
        teacher_email: teacherEmail,
        class_name: value.className,
        board: value.board,
        subject: value.subject,
        topic: value.topic,
        language: value.language,
        needed_by: value.neededBy,
        preferred_time: value.preferredTime || null,
        duration: value.duration,
        delivery: value.delivery,
        notes: value.notes || null,
        status: "open",
      }])
      .select("id")
      .single();

    if (error) {
      console.error("Request insert failed:", error.message);
      return fail(res, 500, "Could not save your request. Please try again.");
    }

    const [teacherMail, adminMail] = await Promise.all([
      email.sendRequestConfirmationEmail(teacherEmail, value.teacherName, value.topic, value.subject, value.neededBy, data.id),
      email.sendAdminNewRequestAlert(value.teacherName, teacherEmail, value.topic, value.subject, value.className, value.board, value.neededBy, data.id),
    ]);

    return res.status(201).json({
      ok: true,
      id: data.id,
      message: "Presentation request created.",
      emails: { confirmation: teacherMail, adminAlert: adminMail },
    });
  } catch (err) {
    console.error("Create request error:", err);
    return fail(res, 500, "Something went wrong while saving your request.");
  }
});

// ---------------------------------------------------------------------------
// 3. Upload presentation (admin)
// ---------------------------------------------------------------------------
const FILE_TYPES = {
  ".pdf": { mime: "application/pdf", magic: (b) => b.slice(0, 5).toString("latin1") === "%PDF-" },
  ".pptx": {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    magic: (b) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04, // ZIP container
  },
  ".ppt": {
    mime: "application/vnd.ms-powerpoint",
    magic: (b) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0, // OLE2
  },
};
const ACCEPTED_CLIENT_MIMES = new Set([
  ...Object.values(FILE_TYPES).map((t) => t.mime),
  "application/octet-stream", // some browsers send this for .ppt/.pptx; the file signature is verified below
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1, fields: 5 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!FILE_TYPES[ext]) return cb(new Error("INVALID_FILE_TYPE"));
    if (!ACCEPTED_CLIENT_MIMES.has(file.mimetype)) return cb(new Error("INVALID_FILE_TYPE"));
    cb(null, true);
  },
});

function safeFileName(original) {
  const ext = path.extname(original || "").toLowerCase();
  const base = path
    .basename(original || "presentation", ext)
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "presentation";
  return `${base}${ext}`;
}

router.post(
  "/requests/:id/upload",
  adminWriteLimiter,
  requireSupabase,
  requireAuth,
  requireAdmin,
  validateId,
  upload.single("file"),
  async (req, res) => {
    let storagePath = null;
    try {
      const { id } = req.params;
      const file = req.file;
      if (!file) return fail(res, 400, "No file was uploaded.");

      const ext = path.extname(file.originalname).toLowerCase();
      const type = FILE_TYPES[ext];
      if (!file.buffer.length || !type.magic(file.buffer)) {
        return fail(res, 400, `The file content does not match a valid ${ext} file.`);
      }

      const adminNotes = str(req.body.adminNotes).slice(0, 2000);
      const notify = req.body.notifyTeacher !== "false";

      const { data: existing, error: findErr } = await supabase
        .from("requests")
        .select("id, teacher_email, teacher_name, topic, admin_notes")
        .eq("id", id)
        .maybeSingle();
      if (findErr) {
        console.error("Upload: request lookup failed:", findErr.message);
        return fail(res, 503, "Could not look up the request. Please try again.");
      }
      if (!existing) return fail(res, 404, "Request not found.");

      storagePath = `${id}/${Date.now()}_${safeFileName(file.originalname)}`;
      const { error: uploadError } = await supabase.storage
        .from(config.storageBucket)
        .upload(storagePath, file.buffer, { contentType: type.mime, upsert: false });
      if (uploadError) {
        console.error("Storage upload failed:", uploadError.message);
        storagePath = null;
        return fail(res, 502, "The file could not be stored. Please try again.");
      }

      const deliverableUrl = `storage://${config.storageBucket}/${storagePath}`;
      const { data: updated, error: updateError } = await supabase
        .from("requests")
        .update({
          deliverable_url: deliverableUrl,
          admin_notes: adminNotes || existing.admin_notes,
          status: "ready",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select("teacher_email, teacher_name, topic, admin_notes")
        .single();

      if (updateError) {
        console.error("Upload: DB update failed, removing orphan upload:", updateError.message);
        await supabase.storage.from(config.storageBucket).remove([storagePath]);
        return fail(res, 500, "The file was uploaded but the request could not be updated. Nothing was saved.");
      }

      let emailResult = { sent: false, reason: "Notification skipped." };
      if (notify) {
        emailResult = await email.sendPresentationReadyEmail(
          updated.teacher_email,
          updated.teacher_name,
          updated.topic,
          readyEmailLink(deliverableUrl, id),
          updated.admin_notes
        );
      }

      return res.json({ ok: true, deliverableUrl, status: "ready", email: emailResult });
    } catch (err) {
      console.error("Upload error:", err);
      if (storagePath) {
        try { await supabase.storage.from(config.storageBucket).remove([storagePath]); } catch (_) { /* best effort */ }
      }
      return fail(res, 500, "Upload failed. Please try again.");
    }
  }
);

// ---------------------------------------------------------------------------
// 4. Update a request (admin): status, deliverable link, notes, assignment
// ---------------------------------------------------------------------------
router.patch(
  "/requests/:id/status",
  adminWriteLimiter,
  requireSupabase,
  requireAuth,
  requireAdmin,
  validateId,
  async (req, res) => {
    try {
      const { id } = req.params;
      const body = req.body || {};
      const updates = {};

      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status)) {
          return fail(res, 400, `Status must be one of: ${STATUSES.join(", ")}.`);
        }
        updates.status = body.status;
      }
      if (body.deliverableUrl !== undefined) {
        const val = body.deliverableUrl === null ? "" : str(body.deliverableUrl);
        if (!isValidDeliverable(val, id)) {
          return fail(res, 400, "Deliverable link must be a valid http(s) URL.");
        }
        updates.deliverable_url = val || null;
      }
      if (body.adminNotes !== undefined) {
        const val = str(body.adminNotes);
        if (val.length > 2000) return fail(res, 400, "Notes must be at most 2000 characters.");
        updates.admin_notes = val || null;
      }
      if (body.assignedTo !== undefined) {
        const val = str(body.assignedTo);
        if (val.length > 120) return fail(res, 400, "Assigned volunteer name must be at most 120 characters.");
        updates.assigned_to = val || null;
      }
      if (Object.keys(updates).length === 0) return fail(res, 400, "Nothing to update.");

      const { data: current, error: curErr } = await supabase
        .from("requests")
        .select("status, deliverable_url")
        .eq("id", id)
        .maybeSingle();
      if (curErr) {
        console.error("Status: lookup failed:", curErr.message);
        return fail(res, 503, "Could not look up the request. Please try again.");
      }
      if (!current) return fail(res, 404, "Request not found.");

      const finalStatus = updates.status || current.status;
      const finalUrl = "deliverable_url" in updates ? updates.deliverable_url : current.deliverable_url;
      if (finalStatus === "ready" && !finalUrl) {
        return fail(res, 400, "Attach a presentation (upload or link) before marking a request as Ready.");
      }

      updates.updated_at = new Date().toISOString();
      const { data, error } = await supabase.from("requests").update(updates).eq("id", id).select().single();
      if (error) {
        console.error("Status update failed:", error.message);
        return fail(res, 500, "Could not update the request. Please try again.");
      }

      let emailResult = null;
      if (body.notifyTeacher === true) {
        emailResult =
          data.status === "ready" && data.deliverable_url
            ? await email.sendPresentationReadyEmail(
                data.teacher_email, data.teacher_name, data.topic, readyEmailLink(data.deliverable_url, id), data.admin_notes)
            : await email.sendStatusUpdateEmail(data.teacher_email, data.teacher_name, data.topic, data.status, id);
      }

      return res.json({ ok: true, data, email: emailResult });
    } catch (err) {
      console.error("Status route error:", err);
      return fail(res, 500, "Could not update the request.");
    }
  }
);

// ---------------------------------------------------------------------------
// 5. Delete a request (admin). Stored files are intentionally left in Storage.
// ---------------------------------------------------------------------------
router.delete(
  "/requests/:id",
  adminWriteLimiter,
  requireSupabase,
  requireAuth,
  requireAdmin,
  validateId,
  async (req, res) => {
    try {
      const { data, error } = await supabase.from("requests").delete().eq("id", req.params.id).select("id");
      if (error) {
        console.error("Delete failed:", error.message);
        return fail(res, 500, "Could not delete the request.");
      }
      if (!data || data.length === 0) return fail(res, 404, "Request not found.");
      return res.json({ ok: true });
    } catch (err) {
      console.error("Delete route error:", err);
      return fail(res, 500, "Could not delete the request.");
    }
  }
);

// ---------------------------------------------------------------------------
// 6. Contact form (public, rate limited)
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

router.post("/contact", contactLimiter, requireSupabase, async (req, res) => {
  try {
    const body = req.body || {};
    const name = str(body.name);
    const from = str(body.email);
    const subject = str(body.subject) || "General Inquiry";
    const message = str(body.message);

    if (name.length < 2 || name.length > 120) return fail(res, 400, "Please enter your name (2–120 characters).");
    if (!EMAIL_RE.test(from) || from.length > 254) return fail(res, 400, "Please enter a valid e-mail address.");
    if (subject.length > 150) return fail(res, 400, "Subject is too long.");
    if (message.length < 5 || message.length > 5000) return fail(res, 400, "Message must be 5–5000 characters.");

    const { error } = await supabase
      .from("contact_inquiries")
      .insert([{ name, email: from, subject, message }]);
    if (error) {
      console.error("Contact insert failed:", error.message);
      return fail(res, 500, "Your message could not be saved. Please try again later.");
    }

    const emailResult = await email.sendContactInquiryEmail(name, from, subject, message);
    return res.json({ ok: true, message: "Message received.", email: emailResult });
  } catch (err) {
    console.error("Contact route error:", err);
    return fail(res, 500, "Your message could not be sent. Please try again later.");
  }
});

module.exports = router;
