/**
 * Adhyayan e-mail service.
 *
 * - SMTP settings come from environment variables only.
 * - If SMTP is not configured, NOTHING is sent and every function resolves to
 *   { sent: false, reason: "..." } so callers can report that honestly.
 * - Every dynamic value is HTML-escaped; header values are stripped of line breaks.
 */

const nodemailer = require("nodemailer");
const config = require("../config");

let transporter = null;

function getTransporter() {
  if (!config.smtpConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
    });
  }
  return transporter;
}

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/** Prevent header injection through user-supplied values (names, subjects). */
function header(value = "") {
  return String(value).replace(/[\r\n]+/g, " ").trim().slice(0, 200);
}

function safeUrl(url) {
  return /^https?:\/\/[^\s"'<>]+$/i.test(String(url || "")) ? String(url) : "";
}

const siteUrl = (p) => `${config.primaryFrontendUrl}/${p}`;

function fromAddress(label) {
  const base = config.smtp.from || config.smtp.user;
  // If SMTP_FROM already contains a display name (Name <a@b>), use as-is.
  return base.includes("<") || !label ? base : `"${label}" <${base}>`;
}

function wrapHtmlEmail(title, contentHtml) {
  const logo = safeUrl(config.emailLogoUrl)
    ? `<img src="${esc(config.emailLogoUrl)}" alt="Adhyayan" width="56" height="56" style="display:block;margin:0 auto 10px;border-radius:12px;">`
    : "";
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <style>
    body { margin:0; padding:0; background-color:#fbf9f5; font-family:'Helvetica Neue', Helvetica, Arial, sans-serif; color:#1e2930; }
    .container { max-width:600px; margin:30px auto; background:#ffffff; border-radius:18px; border:1px solid #e5ddd2; overflow:hidden; }
    .header { background:#4c7b74; padding:28px; text-align:center; color:#ffffff; }
    .header h1 { margin:0; font-size:24px; font-weight:700; letter-spacing:0.02em; }
    .header p { margin:6px 0 0; font-size:13px; color:#edf5f3; text-transform:uppercase; letter-spacing:0.1em; }
    .content { padding:32px; font-size:15px; line-height:1.7; color:#3d4d56; word-wrap:break-word; }
    .card { background:#f4eee6; border-radius:12px; padding:20px; margin:20px 0; border:1px solid #e5ddd2; }
    .btn { display:inline-block; background:#4c7b74; color:#ffffff !important; padding:14px 28px; border-radius:999px; text-decoration:none; font-weight:bold; font-size:15px; margin:16px 0; }
    .footer { background:#fbf9f5; border-top:1px solid #e5ddd2; padding:24px; text-align:center; font-size:12px; color:#5e6e78; }
    @media only screen and (max-width:480px) { .content { padding:22px !important; } .container { margin:0 !important; border-radius:0 !important; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      ${logo}
      <h1>Adhyayan</h1>
      <p>Visual Learning for Every Classroom</p>
    </div>
    <div class="content">
      ${contentHtml}
    </div>
    <div class="footer">
      <p><strong>Adhyayan Educational Initiative</strong> &bull; Free for teachers in need</p>
      <p>This is an automated message regarding your presentation request.</p>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Low-level sender. Never throws; always resolves to { sent, reason? }.
 */
async function deliver({ label, to, subject, text, html, replyTo }) {
  const t = getTransporter();
  if (!t) {
    return { sent: false, reason: "SMTP is not configured on the server (SMTP_HOST, SMTP_USER, SMTP_PASS)." };
  }
  if (!to) return { sent: false, reason: "No recipient address configured." };
  try {
    await t.sendMail({
      from: fromAddress(label),
      to,
      replyTo: replyTo || undefined,
      subject: header(subject),
      text,
      html,
    });
    return { sent: true };
  } catch (err) {
    console.error(`E-mail delivery failed (${header(subject)}):`, err.message);
    return { sent: false, reason: "The mail server rejected or could not deliver the message." };
  }
}

// 1. Request confirmation -> teacher
function sendRequestConfirmationEmail(teacherEmail, teacherName, topic, subject, neededBy, requestId) {
  const subjectLine = `We received your presentation request: "${topic}"`;
  const content = `
    <h2 style="color:#1e2930; margin-top:0;">Hello ${esc(teacherName)},</h2>
    <p>Thank you for submitting your presentation request to <strong>Adhyayan</strong>. Our student volunteer team has received your topic specifications and added them to our design queue.</p>
    <div class="card">
      <h3 style="margin-top:0; color:#4c7b74;">Request Details</h3>
      <p style="margin:6px 0;"><strong>Topic:</strong> ${esc(topic)}</p>
      <p style="margin:6px 0;"><strong>Subject:</strong> ${esc(subject)}</p>
      <p style="margin:6px 0;"><strong>Target Date:</strong> ${esc(neededBy)}</p>
      <p style="margin:6px 0;"><strong>Request ID:</strong> <code style="background:#fff; padding:2px 6px; border-radius:4px;">${esc(requestId)}</code></p>
    </div>
    <p>Our student team will structure the lesson from <strong>Basic &rarr; Intermediate &rarr; Advanced</strong> levels and include classroom speaker notes. We will notify you as soon as your presentation is ready.</p>
    <p style="text-align:center;"><a href="${esc(siteUrl(`request-details.html?id=${encodeURIComponent(requestId)}`))}" class="btn">Track Your Request</a></p>
    <p style="margin-bottom:0;">Warm regards,<br><strong>Adhyayan Student Volunteer Team</strong></p>`;
  return deliver({
    label: "Adhyayan",
    to: teacherEmail,
    subject: subjectLine,
    text: `Hello ${teacherName}, we received your request for "${topic}". Target date: ${neededBy}. Track it here: ${siteUrl("dashboard.html")}`,
    html: wrapHtmlEmail(subjectLine, content),
  });
}

// 2. New request alert -> admin team
function sendAdminNewRequestAlert(teacherName, teacherEmail, topic, subject, className, board, neededBy, requestId) {
  const subjectLine = `[New Request] "${topic}" for ${className} (${board})`;
  const content = `
    <h2 style="color:#1e2930; margin-top:0;">New Presentation Queued</h2>
    <p>A new presentation has been requested by an educator:</p>
    <div class="card">
      <p style="margin:6px 0;"><strong>Educator:</strong> ${esc(teacherName)} (${esc(teacherEmail)})</p>
      <p style="margin:6px 0;"><strong>Topic:</strong> ${esc(topic)}</p>
      <p style="margin:6px 0;"><strong>Subject / Grade:</strong> ${esc(subject)} &bull; ${esc(className)} (${esc(board)})</p>
      <p style="margin:6px 0;"><strong>Needed By:</strong> <span style="color:#b45309; font-weight:bold;">${esc(neededBy)}</span></p>
      <p style="margin:6px 0;"><strong>Request ID:</strong> ${esc(requestId)}</p>
    </div>
    <p style="text-align:center;"><a href="${esc(siteUrl(`admin-request.html?id=${encodeURIComponent(requestId)}`))}" class="btn">Open in Volunteer Portal</a></p>`;
  return deliver({
    label: "Adhyayan Dispatch",
    to: config.adminNotificationEmail,
    subject: subjectLine,
    text: `New presentation request from ${teacherName} for "${topic}". Needed by ${neededBy}. ${siteUrl("admin-request.html?id=" + requestId)}`,
    html: wrapHtmlEmail(subjectLine, content),
  });
}

// 3. Presentation ready -> teacher.
//    `downloadUrl` is either an external link (e.g. Google Drive) or the
//    login-protected request page where a fresh secure download link is generated.
function sendPresentationReadyEmail(teacherEmail, teacherName, topic, downloadUrl, adminNotes) {
  const subjectLine = `Your presentation on "${topic}" is ready to download`;
  const link = safeUrl(downloadUrl);
  const content = `
    <h2 style="color:#047857; margin-top:0;">Your Presentation is Ready!</h2>
    <p>Hello ${esc(teacherName)},</p>
    <p>Our student volunteer team has completed your presentation deck for <strong>"${esc(topic)}"</strong>.</p>
    <div class="card" style="background:#ecfdf5; border-color:#a7f3d0;">
      <h3 style="margin-top:0; color:#047857;">Presentation Ready</h3>
      <p style="margin:6px 0;"><strong>Topic:</strong> ${esc(topic)}</p>
      ${adminNotes ? `<p style="margin:6px 0; white-space:pre-wrap;"><strong>Note from the team:</strong> ${esc(adminNotes)}</p>` : ""}
    </div>
    ${link ? `<p style="text-align:center;"><a href="${esc(link)}" class="btn" style="background:#047857;" target="_blank">Open &amp; Download Presentation</a></p>
    <p style="font-size:13px; color:#5e6e78; text-align:center;">If the button does not work, copy this link:<br><a href="${esc(link)}" style="color:#4c7b74;">${esc(link)}</a></p>` : ""}
    <p>The presentation is editable in PowerPoint (.pptx) or Google Slides so you can adapt it to your class.</p>
    <p style="margin-bottom:0;">Warm regards,<br><strong>Adhyayan Student Volunteer Team</strong></p>`;
  return deliver({
    label: "Adhyayan",
    to: teacherEmail,
    subject: subjectLine,
    text: `Hello ${teacherName}, your presentation for "${topic}" is ready! Download: ${link}`,
    html: wrapHtmlEmail(subjectLine, content),
  });
}

// 4. Status update -> teacher
const STATUS_TEXT = {
  open: "Request Received",
  "in-progress": "Student Team Designing",
  ready: "Ready for Download",
  completed: "Completed",
};

function sendStatusUpdateEmail(teacherEmail, teacherName, topic, newStatus, requestId) {
  const subjectLine = `Status update on your presentation: "${topic}"`;
  const label = STATUS_TEXT[newStatus] || newStatus;
  const link = requestId ? siteUrl(`request-details.html?id=${encodeURIComponent(requestId)}`) : siteUrl("dashboard.html");
  const content = `
    <h2 style="color:#1e2930; margin-top:0;">Request Status Update</h2>
    <p>Hello ${esc(teacherName)},</p>
    <p>Your presentation request for <strong>"${esc(topic)}"</strong> is now:</p>
    <div class="card" style="text-align:center;">
      <span style="font-size:20px; font-weight:bold; text-transform:uppercase; color:#4c7b74; letter-spacing:0.05em;">${esc(label)}</span>
    </div>
    <p style="text-align:center;"><a href="${esc(link)}" class="btn">View Your Request</a></p>`;
  return deliver({
    label: "Adhyayan",
    to: teacherEmail,
    subject: subjectLine,
    text: `Status update: "${topic}" is now ${label}. ${link}`,
    html: wrapHtmlEmail(subjectLine, content),
  });
}

// 5. Contact inquiry -> admin team
function sendContactInquiryEmail(name, email, subject, message) {
  const subjectLine = `[Adhyayan Contact Form] ${subject} - from ${name}`;
  const content = `
    <h2 style="color:#1e2930; margin-top:0;">New Message from the Contact Form</h2>
    <div class="card">
      <p style="margin:6px 0;"><strong>From:</strong> ${esc(name)} (<a href="mailto:${esc(email)}">${esc(email)}</a>)</p>
      <p style="margin:6px 0;"><strong>Subject:</strong> ${esc(subject)}</p>
      <hr style="border:0; border-top:1px solid #e5ddd2; margin:12px 0;">
      <p style="margin:6px 0; white-space:pre-wrap;">${esc(message)}</p>
    </div>`;
  return deliver({
    label: "Adhyayan Inquiry",
    to: config.adminNotificationEmail,
    replyTo: email,
    subject: subjectLine,
    text: `Contact message from ${name} (${email}):\n\n${message}`,
    html: wrapHtmlEmail(subjectLine, content),
  });
}

module.exports = {
  sendRequestConfirmationEmail,
  sendAdminNewRequestAlert,
  sendPresentationReadyEmail,
  sendStatusUpdateEmail,
  sendContactInquiryEmail,
  // exported for tests
  _internal: { esc, header, wrapHtmlEmail },
};
