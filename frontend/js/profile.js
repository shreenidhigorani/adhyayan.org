/** Teacher profile: view account details and edit the permitted fields (name, WhatsApp). */

import { supabase, requireUser, signOutUser } from "./supabase.js";
import { escapeHtml, formatDate, errorState, friendlyError } from "./utils.js";

const box = document.getElementById("profileBox");

async function init() {
  const session = await requireUser({ role: "any" });
  if (!session) return;
  if (!session.profile) {
    box.innerHTML = errorState("We couldn't load your profile", "Please refresh the page or try again in a moment.", "retryLoad");
    document.getElementById("retryLoad")?.addEventListener("click", () => location.reload());
    return;
  }
  render(session.user, session.profile);
}

function render(user, profile) {
  const isAdmin = profile.role === "admin";
  box.innerHTML = `
    <form id="profileForm" novalidate>
      <label>
        Full Name
        <input id="pName" type="text" value="${escapeHtml(profile.name || "")}" required minlength="2" maxlength="100" autocomplete="name">
      </label>
      <label>
        WhatsApp Number <span class="help">(optional)</span>
        <input id="pWhatsapp" type="tel" value="${escapeHtml(profile.whatsapp || "")}" maxlength="20" autocomplete="tel" placeholder="+91 XXXXX XXXXX">
      </label>
      <div class="summary-card" style="margin: 8px 0 20px;">
        <div class="summary-row"><span class="summary-label">Email Address</span><span class="summary-value">${escapeHtml(profile.email || user.email || "")}</span></div>
        <div class="summary-row"><span class="summary-label">Account Role</span><span class="summary-value" style="text-transform:capitalize;">${escapeHtml(profile.role || "teacher")}</span></div>
        <div class="summary-row"><span class="summary-label">Member Since</span><span class="summary-value">${escapeHtml(formatDate(profile.created_at))}</span></div>
      </div>
      <p id="profileMsg" class="message" role="status" aria-live="polite"></p>
      <div style="display:flex; gap:12px; flex-wrap:wrap;">
        <button type="submit" id="profileSave" class="btn primary sm">Save Changes</button>
        <a href="${isAdmin ? "admin-dashboard.html" : "dashboard.html"}" class="btn secondary sm">${isAdmin ? "Admin Dashboard" : "Go to My Presentations"}</a>
        ${isAdmin ? "" : '<a href="request.html" class="btn secondary sm">+ Request New PPT</a>'}
      </div>
    </form>`;

  const form = document.getElementById("profileForm");
  const out = document.getElementById("profileMsg");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("pName").value.trim();
    const whatsapp = document.getElementById("pWhatsapp").value.trim();

    if (name.length < 2 || name.length > 100) { out.textContent = "Please enter your full name (2–100 characters)."; return; }
    if (whatsapp && !/^[+0-9 ()-]{7,20}$/.test(whatsapp)) { out.textContent = "Please enter a valid WhatsApp number or leave it empty."; return; }

    const btn = document.getElementById("profileSave");
    btn.disabled = true;
    btn.textContent = "Saving…";
    out.textContent = "";

    // Only name and whatsapp are sent; role/email cannot be changed from the browser (database enforces this).
    const { data, error } = await supabase
      .from("profiles")
      .update({ name, whatsapp: whatsapp || null })
      .eq("id", user.id)
      .select("id");

    btn.disabled = false;
    btn.textContent = "Save Changes";

    if (error || !data || data.length === 0) {
      console.error("Profile update failed:", error);
      out.textContent = error ? friendlyError(error) : "Your profile could not be updated.";
      window.showToast?.("Could not save your profile.", "error");
      return;
    }
    window.showToast?.("Profile updated.", "success");
  });
}

document.getElementById("logoutBtn")?.addEventListener("click", async () => {
  await signOutUser();
  window.showToast?.("Signed out successfully.", "info");
  setTimeout(() => location.href = "index.html", 600);
});

init();
