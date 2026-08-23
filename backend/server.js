/**
 * Adhyayan NGO Backend Server Entry Point
 */

const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const path = require("path");
const apiRoutes = require("./routes/api");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Mount API Routes
app.use("/api", apiRoutes);

// Optional: Serve frontend static files if hosted together
const frontendPath = path.join(__dirname, "../frontend");
app.use(express.static(frontendPath));

// Root fallback
app.get("/", (req, res) => {
  res.sendFile(path.join(frontendPath, "index.html"), (err) => {
    if (err) {
      res.json({
        name: "Adhyayan NGO Backend API",
        version: "1.0.0",
        docs: "/api/health"
      });
    }
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error("Server Error:", err);
  res.status(500).json({
    error: err.message || "Internal server error"
  });
});

app.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🚀 Adhyayan Backend API is running on http://localhost:${PORT}`);
  console.log(`🌐 Health check available at: http://localhost:${PORT}/api/health`);
  console.log(`======================================================\n`);
});
