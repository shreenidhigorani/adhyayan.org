/**
 * Adhyayan Backend REST API Routes
 * Handles presentation requests, file uploads to Supabase Storage, and email dispatches.
 */

const express = require("express");
const multer = require("multer");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");
const router = express.Router();
// ==============================================================================
// Authentication middleware
// Verifies the Supabase access token sent by the frontend.
// ==============================================================================

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        error: "Authentication required."
      });
    }

    const token = authHeader.replace("Bearer ", "").trim();

    if (!token || !supabase) {
      return res.status(401).json({
        error: "Invalid authentication configuration."
      });
    }

    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data.user) {
      return res.status(401).json({
        error: "Invalid or expired authentication token."
      });
    }

    req.user = data.user;

    next();
  } catch (err) {
    console.error("Authentication error:", err);
    return res.status(401).json({
      error: "Authentication failed."
    });
  }
}

// ==============================================================================
// Admin authorization middleware
// Verifies that the authenticated user has role = admin.
// ==============================================================================

async function requireAdmin(req, res, next) {
  try {
    if (!req.user) {
      return res.status(401).json({
        error: "Authentication required."
      });
    }

    const { data: profile, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", req.user.id)
      .single();

    if (error || !profile || profile.role !== "admin") {
      return res.status(403).json({
        error: "Admin access required."
      });
    }

    next();
  } catch (err) {
    console.error("Admin authorization error:", err);
    return res.status(403).json({
      error: "Admin authorization failed."
    });
  }
}
const {
  sendRequestConfirmationEmail,
  sendAdminNewRequestAlert,
  sendPresentationReadyEmail,
  sendStatusUpdateEmail,
  sendContactInquiryEmail
} = require("../services/emailService");

require("dotenv").config();

// Initialize Supabase Client with Service Role Key for backend administration
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

let supabase = null;
if (supabaseUrl && supabaseKey && supabaseUrl !== "https://your-project-ref.supabase.co") {
  supabase = createClient(supabaseUrl, supabaseKey);
  console.log("⚡ Supabase Admin client connected successfully.");
} else {
  console.warn("⚠️ Supabase credentials not set in backend/.env. API running in standalone mode.");
}

// Multer memory storage configuration for file uploads (max 50MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = [".pptx", ".ppt", ".pdf", ".zip"];
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only .pptx, .ppt, .pdf, and .zip presentation files are allowed."));
    }
  }
});

// ==============================================================================
// 1. Health Check
// ==============================================================================
router.get("/health", (req, res) => {
  res.json({
    status: "ok",
    service: "Adhyayan Backend API",
    time: new Date().toISOString(),
    supabaseConnected: Boolean(supabase)
  });
});

// ==============================================================================
// 2. Submit Presentation Request & Dispatch Automated Emails
// ==============================================================================
router.post("/requests", requireAuth, async (req, res) => {
  try {
  const {
    teacherName,
    teacherEmail,
    className,
    board,
    subject,
    topic,
    language,
    neededBy,
    preferredTime,
    duration,
    delivery,
    notes
} = req.body;

const userId = req.user.id;

    if (!teacherName || !teacherEmail || !subject || !topic || !neededBy) {
      return res.status(400).json({ error: "Missing required fields for presentation request." });
    }

    let requestId = "req-" + Date.now();

    // If Supabase is connected, insert record
    if (supabase) {
      const { data, error } = await supabase
        .from("requests")
        .insert([{
          user_id: userId,
          teacher_name: teacherName,
          teacher_email: teacherEmail,
          class_name: className,
          board: board,
          subject: subject,
          topic: topic,
          language: language || "English",
          needed_by: neededBy,
          preferred_time: preferredTime || null,
          duration: duration || "20–30 minutes",
          delivery: delivery || "Email",
          notes: notes || null,
          status: "open"
        }])
        .select()
        .single();

      if (error) {
        console.error("Supabase insert error:", error);
        return res.status(500).json({ error: error.message });
      }
      requestId = data.id;
    }

    // Trigger Automated Email Confirmations asynchronously
    sendRequestConfirmationEmail(teacherEmail, teacherName, topic, subject, neededBy, requestId).catch(console.error);
    sendAdminNewRequestAlert(teacherName, teacherEmail, topic, subject, className, board, neededBy, requestId).catch(console.error);

    return res.status(201).json({
      ok: true,
      message: "Presentation request created and notification emails dispatched.",
      id: requestId
    });

  } catch (err) {
    console.error("Create request route error:", err);
    return res.status(500).json({ error: err.message });
  }
});

// ==============================================================================
// 3. Upload PPT File to Supabase Storage & Notify Teacher (Admin)
// ==============================================================================
router.post(
  "/requests/:id/upload",
  requireAuth,
  requireAdmin,
  upload.single("file"),
  async (req, res) => {
  try {
    const { id } = req.params;
    const file = req.file;
    const adminNotes = req.body.adminNotes || "";

    if (!file) {
      return res.status(400).json({ error: "No file was uploaded." });
    }

    let deliverableUrl = "";

    if (supabase) {
      // 1. Upload file buffer to Supabase Storage 'presentations' bucket
      const sanitizedName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${id}/${Date.now()}_${sanitizedName}`;

      const { error: uploadError } = await supabase.storage
        .from("presentations")
        .upload(storagePath, file.buffer, {
          contentType: file.mimetype,
          upsert: true
        });

      if (uploadError) {
        console.error("Supabase storage upload error:", uploadError);
        return res.status(500).json({ error: "Storage upload failed: " + uploadError.message });
      }

      // 2. Get Public Download URL
      const { data: publicData } = supabase.storage
        .from("presentations")
        .getPublicUrl(storagePath);

      deliverableUrl = publicData.publicUrl;

      // 3. Update Request in Database
      const { data: reqData, error: updateError } = await supabase
        .from("requests")
        .update({
          deliverable_url: deliverableUrl,
          admin_notes: adminNotes,
          status: "ready",
          updated_at: new Date().toISOString()
        })
        .eq("id", id)
        .select()
        .single();

      if (updateError) {
        console.error("Failed to update request with deliverable:", updateError);
      }

      // 4. Send Automated "Presentation Ready" Email to Teacher
      if (reqData && reqData.teacher_email) {
        sendPresentationReadyEmail(
          reqData.teacher_email,
          reqData.teacher_name,
          reqData.topic,
          deliverableUrl,
          adminNotes
        ).catch(console.error);
      }

    } else {
      // Mock mode for local testing
      deliverableUrl = `https://adhyayan.org/storage/mock/${id}/${file.originalname}`;
    }

    return res.json({
      ok: true,
      message: "Presentation uploaded successfully and educator notified via email.",
      deliverableUrl,
      status: "ready"
    });

  } catch (err) {
    console.error("Upload error:", err);
    return res.status(500).json({ error: err.message });
  }
});

// ==============================================================================
// 4. Update Request Status (Admin)
// ==============================================================================
router.patch(
  "/requests/:id/status",
  requireAuth,
  requireAdmin,
  async (req, res) => {
  try {
    const { id } = req.params;
    const { status, deliverableUrl, adminNotes, notifyTeacher } = req.body;

    if (supabase) {
      const updates = {
        status,
        updated_at: new Date().toISOString()
      };
      if (deliverableUrl !== undefined) updates.deliverable_url = deliverableUrl;
      if (adminNotes !== undefined) updates.admin_notes = adminNotes;

      const { data, error } = await supabase
        .from("requests")
        .update(updates)
        .eq("id", id)
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });

      // Send status email if requested
      if (notifyTeacher && data && data.teacher_email) {
        if (status === "ready" && data.deliverable_url) {
          sendPresentationReadyEmail(data.teacher_email, data.teacher_name, data.topic, data.deliverable_url, adminNotes).catch(console.error);
        } else {
          sendStatusUpdateEmail(data.teacher_email, data.teacher_name, data.topic, status).catch(console.error);
        }
      }

      return res.json({ ok: true, data });
    }

    return res.json({ ok: true, message: "Status updated (mock mode)." });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ==============================================================================
// 5. Contact Inquiries & Feedback
// ==============================================================================
router.post("/contact", async (req, res) => {
  try {
    const { name, email, subject, message } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({ error: "Name, email, and message are required." });
    }

    if (supabase) {
      await supabase.from("contact_inquiries").insert([{ name, email, subject: subject || "General Inquiry", message }]);
    }

    // Forward to volunteer team email
    sendContactInquiryEmail(name, email, subject || "General Inquiry", message).catch(console.error);

    return res.json({ ok: true, message: "Message received and dispatched to our student team." });

  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
