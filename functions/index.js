const { onRequest } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
initializeApp();

exports.api = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== "GET") return res.status(405).json({error:"Method not allowed"});
  if (req.path === "/api/health") return res.json({ok:true, service:"Adhyayan"});
  return res.status(404).json({error:"Not found"});
});