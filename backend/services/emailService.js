/**
 * Adhyayan Automated Email Service
 * Handles transactional HTML email dispatches to teachers and student volunteer team.
 */

const nodemailer = require("nodemailer");
require("dotenv").config();

// Create Nodemailer Transporter
let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  const isConfigured = process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_USER !== "your-email@gmail.com";

  if (isConfigured) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: parseInt(process.env.SMTP_PORT || "587", 10),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
    console.log("📧 Live SMTP Transporter initialized successfully.");
  } else {
    // Development fallback mock transporter (logs to console)
    transporter = {
      sendMail: async (options) => {
        console.log("\n=======================================================");
        console.log("📨 [DEV EMAIL DISPATCH MOCK]");
        console.log(`To: ${options.to}`);
        console.log(`Subject: ${options.subject}`);
        console.log(`Preview: ${(options.text || "").substring(0, 140)}...`);
        console.log("=======================================================\n");
        return { messageId: "mock-" + Date.now() };
      }
    };
    console.log("ℹ️ SMTP credentials not configured. Email service running in Console Preview Mode.");
  }

  return transporter;
}

// Global Brand Header/Footer HTML Wrapper
function wrapHtmlEmail(title, contentHtml) {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { margin:0; padding:0; background-color:#fbf9f5; font-family:'Helvetica Neue', Helvetica, Arial, sans-serif; color:#1e2930; }
    .container { max-width:600px; margin:30px auto; background:#ffffff; border-radius:18px; border:1px solid #e5ddd2; overflow:hidden; box-shadow:0 6px 24px rgba(30,41,48,0.05); }
    .header { background:#4c7b74; padding:28px; text-align:center; color:#ffffff; }
    .header h1 { margin:0; font-size:24px; font-weight:700; letter-spacing:0.02em; }
    .header p { margin:6px 0 0; font-size:13px; color:#edf5f3; text-transform:uppercase; letter-spacing:0.1em; }
    .content { padding:32px; font-size:15px; line-height:1.7; color:#3d4d56; }
    .card { background:#f4eee6; border-radius:12px; padding:20px; margin:20px 0; border:1px solid #e5ddd2; }
    .btn { display:inline-block; background:#4c7b74; color:#ffffff !important; padding:14px 28px; border-radius:999px; text-decoration:none; font-weight:bold; font-size:15px; margin:16px 0; }
    .footer { background:#fbf9f5; border-top:1px solid #e5ddd2; padding:24px; text-align:center; font-size:12px; color:#667680; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Adhyayan</h1>
      <p>Visual Learning for Every Classroom</p>
    </div>
    <div class="content">
      ${contentHtml}
    </div>
    <div class="footer">
      <p><strong>Adhyayan Educational Initiative</strong> • Free for teachers in need</p>
      <p>This is an automated message regarding your presentation request.</p>
    </div>
  </div>
</body>
</html>
  `;
}

// 1. Send Request Confirmation to Teacher
async function sendRequestConfirmationEmail(teacherEmail, teacherName, topic, subject, neededBy, requestId) {
  const t = getTransporter();
  const subjectLine = `We received your presentation request: "${topic}"`;
  
  const content = `
    <h2 style="color:#1e2930; margin-top:0;">Hello ${teacherName},</h2>
    <p>Thank you for submitting your presentation request to <strong>Adhyayan</strong>. Our collegiate volunteer team has received your topic specifications and added it to our design queue.</p>
    
    <div class="card">
      <h3 style="margin-top:0; color:#4c7b74;">Request Details</h3>
      <p style="margin:6px 0;"><strong>Topic:</strong> ${topic}</p>
      <p style="margin:6px 0;"><strong>Subject:</strong> ${subject}</p>
      <p style="margin:6px 0;"><strong>Target Date:</strong> ${neededBy}</p>
      <p style="margin:6px 0;"><strong>Request ID:</strong> <code style="background:#fff; padding:2px 6px; border-radius:4px;">${requestId}</code></p>
    </div>

    <p>Our student team will structure the lesson from <strong>Basic ➔ Intermediate ➔ Advanced</strong> levels and include classroom speaker notes. We will notify you the moment your presentation is ready for download.</p>

    <p style="text-align:center;">
      <a href="https://adhyayan.org/dashboard.html" class="btn">Track on Educator Dashboard</a>
    </p>

    <p style="margin-bottom:0;">Warm regards,<br><strong>Adhyayan Student Volunteer Team</strong></p>
  `;

  return await t.sendMail({
    from: process.env.SMTP_FROM || '"Adhyayan" <team@adhyayan.org>',
    to: teacherEmail,
    subject: subjectLine,
    text: `Hello ${teacherName}, we received your request for "${topic}". Target Date: ${neededBy}. Track on your dashboard.`,
    html: wrapHtmlEmail(subjectLine, content)
  });
}

// 2. Send New Request Alert to Admin / Volunteer Collective
async function sendAdminNewRequestAlert(teacherName, teacherEmail, topic, subject, className, board, neededBy, requestId) {
  const t = getTransporter();
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "team@adhyayan.org";
  const subjectLine = `[New Request Queue] "${topic}" for ${className} (${board})`;

  const content = `
    <h2 style="color:#1e2930; margin-top:0;">New Presentation Queued! 📚</h2>
    <p>A new presentation has been requested by an educator. Details below:</p>

    <div class="card">
      <p style="margin:6px 0;"><strong>Educator:</strong> ${teacherName} (${teacherEmail})</p>
      <p style="margin:6px 0;"><strong>Topic:</strong> ${topic}</p>
      <p style="margin:6px 0;"><strong>Subject / Grade:</strong> ${subject} • ${className} (${board})</p>
      <p style="margin:6px 0;"><strong>Needed By:</strong> <span style="color:#b45309; font-weight:bold;">${neededBy}</span></p>
      <p style="margin:6px 0;"><strong>Request ID:</strong> ${requestId}</p>
    </div>

    <p style="text-align:center;">
      <a href="https://adhyayan.org/admin-request.html?id=${requestId}" class="btn">Open in Volunteer Admin Portal</a>
    </p>
  `;

  return await t.sendMail({
    from: process.env.SMTP_FROM || '"Adhyayan Dispatch" <team@adhyayan.org>',
    to: adminEmail,
    subject: subjectLine,
    text: `New presentation request from ${teacherName} for "${topic}". Needed by ${neededBy}.`,
    html: wrapHtmlEmail(subjectLine, content)
  });
}

// 3. Send Presentation Ready & PPT Download Link to Teacher
async function sendPresentationReadyEmail(teacherEmail, teacherName, topic, deliverableUrl, adminNotes) {
  const t = getTransporter();
  const subjectLine = `Your presentation on "${topic}" is ready to download! 🎉`;

  const content = `
    <h2 style="color:#047857; margin-top:0;">Your Presentation is Ready! 🎉</h2>
    <p>Hello ${teacherName},</p>
    <p>We are delighted to let you know that our student volunteer team has completed your presentation deck for <strong>"${topic}"</strong>.</p>

    <div class="card" style="background:#ecfdf5; border-color:#a7f3d0;">
      <h3 style="margin-top:0; color:#047857;">Presentation Deliverable Attached</h3>
      <p style="margin:6px 0;"><strong>Topic:</strong> ${topic}</p>
      ${adminNotes ? `<p style="margin:6px 0;"><strong>Volunteer Notes:</strong> ${adminNotes}</p>` : ''}
    </div>

    <p style="text-align:center;">
      <a href="${deliverableUrl}" class="btn" style="background:#047857;" target="_blank">📥 Open & Download Presentation</a>
    </p>

    <p style="font-size:13px; color:#667680; text-align:center;">
      Direct link: <a href="${deliverableUrl}" target="_blank" style="color:#4c7b74;">${deliverableUrl}</a>
    </p>

    <p>The presentation is fully editable in PowerPoint (.pptx) or Google Slides so you can adapt it to your class period.</p>
    <p>Best wishes for your lesson!</p>
    <p style="margin-bottom:0;">Warm regards,<br><strong>Adhyayan Student Volunteer Team</strong></p>
  `;

  return await t.sendMail({
    from: process.env.SMTP_FROM || '"Adhyayan" <team@adhyayan.org>',
    to: teacherEmail,
    subject: subjectLine,
    text: `Hello ${teacherName}, your presentation for "${topic}" is ready! Download here: ${deliverableUrl}`,
    html: wrapHtmlEmail(subjectLine, content)
  });
}

// 4. Send Status Update Notification
async function sendStatusUpdateEmail(teacherEmail, teacherName, topic, newStatus) {
  const t = getTransporter();
  const subjectLine = `Status update on your presentation: "${topic}"`;

  const content = `
    <h2 style="color:#1e2930; margin-top:0;">Request Status Update</h2>
    <p>Hello ${teacherName},</p>
    <p>Your presentation request for <strong>"${topic}"</strong> has been updated to:</p>
    
    <div class="card" style="text-align:center;">
      <span style="font-size:20px; font-weight:bold; text-transform:uppercase; color:#4c7b74; letter-spacing:0.05em;">
        ${newStatus}
      </span>
    </div>

    <p style="text-align:center;">
      <a href="https://adhyayan.org/dashboard.html" class="btn">View on Dashboard</a>
    </p>
  `;

  return await t.sendMail({
    from: process.env.SMTP_FROM || '"Adhyayan" <team@adhyayan.org>',
    to: teacherEmail,
    subject: subjectLine,
    text: `Status update: "${topic}" is now ${newStatus}.`,
    html: wrapHtmlEmail(subjectLine, content)
  });
}

// 5. Send Contact Inquiry to Admin
async function sendContactInquiryEmail(name, email, subject, message) {
  const t = getTransporter();
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL || "team@adhyayan.org";
  const subjectLine = `[Adhyayan Contact Form] ${subject} - from ${name}`;

  const content = `
    <h2 style="color:#1e2930; margin-top:0;">New Message from Contact Form</h2>
    <div class="card">
      <p style="margin:6px 0;"><strong>From:</strong> ${name} (<a href="mailto:${email}">${email}</a>)</p>
      <p style="margin:6px 0;"><strong>Subject:</strong> ${subject}</p>
      <hr style="border:0; border-top:1px solid #e5ddd2; margin:12px 0;">
      <p style="margin:6px 0; white-space:pre-wrap;">${message}</p>
    </div>
  `;

  return await t.sendMail({
    from: process.env.SMTP_FROM || '"Adhyayan Inquiry" <team@adhyayan.org>',
    to: adminEmail,
    replyTo: email,
    subject: subjectLine,
    text: `Contact message from ${name} (${email}):\n\n${message}`,
    html: wrapHtmlEmail(subjectLine, content)
  });
}

module.exports = {
  sendRequestConfirmationEmail,
  sendAdminNewRequestAlert,
  sendPresentationReadyEmail,
  sendStatusUpdateEmail,
  sendContactInquiryEmail
};
