/**
 * Adhyayan backend entry point.
 */

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const path = require("path");
const multer = require("multer");

const config = require("./config");
const apiRoutes = require("./routes/api");

const problems = config.problems();
if (problems.length) {
  console.error("\nConfiguration problems:\n - " + problems.join("\n - "));
  console.error("See backend/.env.example. The API will answer 503 until these are fixed.\n");
  if (config.isProduction) process.exit(1);
}
if (!config.smtpConfigured()) {
  console.warn("SMTP is not configured: e-mails will NOT be sent (API responses will say so).");
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", config.trustProxy);

// ---- Security headers (CSP is left to the static host; this server mainly returns JSON)
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "same-site" } }));

// ---- CORS: only the configured frontend origin(s) (+ localhost in development)
const allowedOrigins = new Set(config.frontendUrls);
if (!config.isProduction) {
  ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5500", "http://127.0.0.1:5500", "http://localhost:8080"]
    .forEach((o) => allowedOrigins.add(o));
}
app.use(
  cors({
    origin(origin, cb) {
      // Same-origin and non-browser requests send no Origin header.
      if (!origin || allowedOrigins.has(origin)) return cb(null, true);
      return cb(null, false);
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  })
);

app.use(morgan(config.isProduction ? "combined" : "dev"));
app.use(express.json({ limit: "100kb" }));

// ---- API
app.use("/api", apiRoutes);
app.use("/api", (req, res) => res.status(404).json({ ok: false, error: "Not found." }));

// ---- Optional: serve the static frontend from the same server
if (config.serveFrontend) {
  const frontendPath = path.join(__dirname, "../frontend");
  app.use(express.static(frontendPath, { extensions: ["html"], maxAge: config.isProduction ? "1h" : 0 }));
}

// ---- Error handler (never leaks internal messages)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    return res.status(tooBig ? 413 : 400).json({
      ok: false,
      error: tooBig ? "File is too large (maximum 50 MB)." : "Invalid upload.",
    });
  }
  if (err && err.message === "INVALID_FILE_TYPE") {
    return res.status(400).json({ ok: false, error: "Only .pptx, .ppt and .pdf files are allowed." });
  }
  if (err && err.type === "entity.too.large") return res.status(413).json({ ok: false, error: "Request body too large." });
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ ok: false, error: "Invalid JSON body." });

  console.error("Unhandled error:", err);
  res.status(500).json({ ok: false, error: "Internal server error." });
});

process.on("unhandledRejection", (reason) => console.error("Unhandled rejection:", reason));

if (require.main === module) {
  app.listen(config.port, () => {
    console.log(`Adhyayan API listening on port ${config.port}`);
    console.log(`Health check: /api/health`);
  });
}

module.exports = app;
