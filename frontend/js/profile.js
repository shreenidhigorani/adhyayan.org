import { supabase, onAuthStateChanged, getUserProfile } from "./supabase.js";

const box = document.getElementById("profileBox");

onAuthStateChanged(async (user) => {
  if (!user) {
    location.href = "login.html";
    return;
  }

  try {
    const profile = await getUserProfile(user.id);
    const data = profile || {};
    const createdAt = data.created_at ? new Date(data.created_at).toLocaleDateString("en-IN", {
      year: 'numeric', month: 'long', day: 'numeric'
    }) : "Recent";

    box.innerHTML = `
      <div class="summary-card" style="margin-bottom: 24px;">
        <div class="summary-row">
          <span class="summary-label">Full Name</span>
          <span class="summary-value">${safe(data.name || "Educator")}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Email Address</span>
          <span class="summary-value">${safe(data.email || user.email || "")}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">WhatsApp Number</span>
          <span class="summary-value">${safe(data.whatsapp || "Not added")}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Account Role</span>
          <span class="summary-value" style="text-transform:capitalize;">${safe(data.role || "Teacher")}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Member Since</span>
          <span class="summary-value">${createdAt}</span>
        </div>
      </div>

      <div style="display:flex; gap:12px; flex-wrap:wrap;">
        <a href="dashboard.html" class="btn primary sm">Go to My Presentations</a>
        <a href="request.html" class="btn secondary sm">+ Request New PPT</a>
      </div>
    `;

  } catch (err) {
    console.error("Profile load error:", err);
  }
});

document.getElementById("logoutBtn")?.addEventListener("click", () => {
  supabase.auth.signOut().then(() => {
    if (window.showToast) window.showToast("Signed out successfully.", "info");
    setTimeout(() => location.href = "index.html", 600);
  });
});

function safe(v = "") {
  return String(v).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[c]));
}