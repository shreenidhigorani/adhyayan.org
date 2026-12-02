/**
 * Central, validated configuration for the Adhyayan backend.
 * Every value comes from environment variables (see backend/.env.example).
 * Nothing in here is a credential default.
 */

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const env = process.env;
const isProduction = env.NODE_ENV === "production";

function list(value) {
  return String(value || "")
    .split(",")
    .map((v) => v.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

const frontendUrls = list(env.FRONTEND_URL);

const config = {
  isProduction,
  port: parseInt(env.PORT || "3000", 10),

  supabaseUrl: (env.SUPABASE_URL || "").trim(),
  // Server-side only. NEVER expose this key to the browser.
  supabaseServiceRoleKey: (env.SUPABASE_SERVICE_ROLE_KEY || "").trim(),

  // First entry is the canonical public site URL (used in e-mail links).
  frontendUrls,
  primaryFrontendUrl: frontendUrls[0] || "http://localhost:3000",

  // Serve ../frontend from this server (simplest single-host deployment).
  serveFrontend: env.SERVE_FRONTEND ? env.SERVE_FRONTEND === "true" : !isProduction,
  trustProxy: env.TRUST_PROXY ? parseInt(env.TRUST_PROXY, 10) : isProduction ? 1 : 0,

  smtp: {
    host: (env.SMTP_HOST || "").trim(),
    port: parseInt(env.SMTP_PORT || "587", 10),
    secure: env.SMTP_SECURE === "true" || env.SMTP_PORT === "465",
    user: (env.SMTP_USER || "").trim(),
    pass: env.SMTP_PASS || "",
    from: (env.SMTP_FROM || "").trim(),
  },
  adminNotificationEmail: (env.ADMIN_NOTIFICATION_EMAIL || "").trim(),
  emailLogoUrl: (env.EMAIL_LOGO_URL || "").trim(),

  storageBucket: "presentations",
  maxUploadBytes: 50 * 1024 * 1024,
};

/** Returns a list of human-readable problems that prevent the API from working. */
config.problems = function problems() {
  const out = [];
  if (!config.supabaseUrl) out.push("SUPABASE_URL is not set.");
  else if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(config.supabaseUrl)) {
    out.push("SUPABASE_URL does not look like https://<project-ref>.supabase.co");
  }
  if (!config.supabaseServiceRoleKey) out.push("SUPABASE_SERVICE_ROLE_KEY is not set.");
  if (isProduction && frontendUrls.length === 0) {
    out.push("FRONTEND_URL is not set (required in production for CORS and e-mail links).");
  }
  return out;
};

config.smtpConfigured = function smtpConfigured() {
  const s = config.smtp;
  return Boolean(s.host && s.user && s.pass);
};

module.exports = config;
