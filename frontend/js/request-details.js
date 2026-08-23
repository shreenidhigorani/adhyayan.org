import { supabase, onAuthStateChanged } from "./supabase.js";

const id = new URLSearchParams(location.search).get("id");
const box = document.getElementById("detailsCard");

window.copyDeliverable = function(url) {
  navigator.clipboard.writeText(url).then(() => {
    if (window.showToast) window.showToast("Presentation link copied to clipboard!", "success");
  });
};

onAuthStateChanged(async (user) => {
  if (!user) {
    location.href = "login.html?redirect=" + encodeURIComponent(location.href);
    return;
  }

  if (!id) {
    box.innerHTML = `
      <div class="empty">
        <h3>Invalid Request Link</h3>
        <p class="muted">No presentation request ID was provided.</p>
        <a href="dashboard.html" class="btn primary" style="margin-top:16px;">Return to Dashboard</a>
      </div>
    `;
    return;
  }

  await loadRequestDetails(user.id);

  // Subscribe to real-time status updates on this request
  supabase
    .channel(`request-${id}-channel`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "requests",
        filter: `id=eq.${id}`
      },
      () => {
        loadRequestDetails(user.id);
      }
    )
    .subscribe();
});

async function loadRequestDetails(currentUserId) {
  try {
    const { data, error } = await supabase
      .from("requests")
      .select("*")
      .eq("id", id)
      .single();

    if (error || !data) {
      box.innerHTML = `
        <div class="empty">
          <div class="empty-icon">❌</div>
          <h3>Request Not Found</h3>
          <p class="muted">This presentation request may have been removed or does not exist.</p>
          <a href="dashboard.html" class="btn primary" style="margin-top:16px;">Return to Dashboard</a>
        </div>
      `;
      return;
    }

    // Security check: teacher can only see their own request
    if (data.user_id && data.user_id !== currentUserId) {
      box.innerHTML = `
        <div class="empty">
          <div class="empty-icon">🔒</div>
          <h3>Access Restricted</h3>
          <p class="muted">You do not have permission to view this presentation request.</p>
        </div>
      `;
      return;
    }

    const status = data.status || "open";

    // Progress timeline status mapping
    const isStep1 = true;
    const isStep2 = status === "in-progress" || status === "ready" || status === "completed";
    const isStep3 = status === "ready" || status === "completed";

    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px; margin-bottom: 24px;">
        <div>
          <span class="eyebrow">PRESENTATION REQUEST STATUS</span>
          <h1 style="font-size: 2.2rem; margin-top: 4px;">${safe(data.topic)}</h1>
          <div style="display:flex; gap:8px; margin-top: 10px; flex-wrap:wrap;">
            <span class="pill" style="background:var(--teal-light); color:var(--teal-dark); font-weight:700;">${safe(data.subject)}</span>
            <span class="pill">${safe(data.class_name)}</span>
            <span class="pill">${safe(data.board)}</span>
          </div>
        </div>

        <span class="badge ${status}" style="font-size: 0.95rem; padding: 6px 16px;">
          <span class="badge-dot"></span>
          Status: ${status}
        </span>
      </div>

      <!-- Visual Step Progress Stepper -->
      <div style="background: var(--soft); border-radius: var(--radius-md); padding: 24px; margin-bottom: 28px; border: 1px solid var(--line);">
        <div style="display: flex; justify-content: space-between; position: relative;">
          <div style="text-align:center; flex:1;">
            <div style="width:32px; height:32px; border-radius:50%; background:${isStep1 ? 'var(--teal)' : 'var(--line)'}; color:#fff; display:grid; place-items:center; margin:0 auto 8px; font-weight:700; font-size:0.85rem;">✓</div>
            <strong style="font-size:0.85rem; display:block;">Submitted</strong>
            <small class="muted" style="font-size:0.75rem;">Request in queue</small>
          </div>
          <div style="text-align:center; flex:1;">
            <div style="width:32px; height:32px; border-radius:50%; background:${isStep2 ? 'var(--teal)' : 'var(--paper)'}; border:2px solid ${isStep2 ? 'var(--teal)' : 'var(--line)'}; color:${isStep2 ? '#fff' : 'var(--muted)'}; display:grid; place-items:center; margin:0 auto 8px; font-weight:700; font-size:0.85rem;">${isStep2 ? '✓' : '2'}</div>
            <strong style="font-size:0.85rem; display:block;">Designing</strong>
            <small class="muted" style="font-size:0.75rem;">Student team drafting</small>
          </div>
          <div style="text-align:center; flex:1;">
            <div style="width:32px; height:32px; border-radius:50%; background:${isStep3 ? 'var(--emerald)' : 'var(--paper)'}; border:2px solid ${isStep3 ? 'var(--emerald)' : 'var(--line)'}; color:${isStep3 ? '#fff' : 'var(--muted)'}; display:grid; place-items:center; margin:0 auto 8px; font-weight:700; font-size:0.85rem;">${isStep3 ? '✓' : '3'}</div>
            <strong style="font-size:0.85rem; display:block; color:${isStep3 ? 'var(--emerald)' : 'inherit'};">Ready</strong>
            <small class="muted" style="font-size:0.75rem;">Available to download</small>
          </div>
        </div>
      </div>

      <!-- Deliverable Link Banner (If attached) -->
      ${data.deliverable_url ? `
        <div class="deliverable-box">
          <div>
            <span class="eyebrow" style="color:var(--status-ready-text);">SLIDE DECK READY FOR DOWNLOAD</span>
            <h3 style="margin-top:2px;">Your completed presentation is ready!</h3>
            <p class="muted" style="font-size: 0.9rem; margin-top: 4px;">
              Created by the Adhyayan volunteer team in editable format (.pptx / Google Slides).
            </p>
          </div>
          <div style="display:flex; gap:10px; align-items:center;">
            <a href="${safe(data.deliverable_url)}" target="_blank" rel="noopener noreferrer" class="btn primary">
              📥 Open / Download Slides
            </a>
            <button class="btn secondary sm" onclick="copyDeliverable('${safe(data.deliverable_url)}')">
              📋 Copy Link
            </button>
          </div>
        </div>
      ` : `
        <div class="advisory-box">
          <div class="advisory-icon">⏳</div>
          <div>
            <strong>In Preparation Queue:</strong>
            <p class="muted" style="font-size: 0.88rem; margin-top: 2px;">
              Our collegiate volunteer team is actively working on your deck. Once finished, a direct download link will appear right here and be dispatched via your preferred delivery channel.
            </p>
          </div>
        </div>
      `}

      <!-- Detailed Specification Grid -->
      <h3 style="margin: 28px 0 16px;">Request Specification</h3>
      <div class="summary-card">
        <div class="summary-row">
          <span class="summary-label">Educator Name</span>
          <span class="summary-value">${safe(data.teacher_name)}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Class & Board</span>
          <span class="summary-value">${safe(data.class_name)} • ${safe(data.board)}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Subject & Topic</span>
          <span class="summary-value">${safe(data.subject)} — ${safe(data.topic)}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Date Needed By</span>
          <span class="summary-value">${safe(data.needed_by)} ${data.preferred_time ? '(' + safe(data.preferred_time) + ')' : ''}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Language</span>
          <span class="summary-value">${safe(data.language || "English")}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Expected Duration</span>
          <span class="summary-value">${safe(data.duration || "20–30 minutes")}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Delivery Channel</span>
          <span class="summary-value">${safe(data.delivery || "Email")}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Syllabus Notes / Focus</span>
          <span class="summary-value" style="max-width: 60%;">${safe(data.notes || "No special notes provided")}</span>
        </div>
      </div>
    `;

  } catch (err) {
    console.error("Load request details error", err);
  }
}

function safe(v = "") {
  return String(v).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[c]));
}