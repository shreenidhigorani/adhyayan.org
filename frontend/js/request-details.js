/** Teacher view of a single request (status stepper + download). */

import { supabase, requireUser } from "./supabase.js";
import { escapeHtml, statusInfo, formatDate, errorState, friendlyError } from "./utils.js";
import { bindDownloadButtons, isExternalLink } from "./deliverables.js";

const id = new URLSearchParams(location.search).get("id");
const box = document.getElementById("detailsCard");
let userId = null;
let channel = null;

window.copyDeliverable = function (url) {
  navigator.clipboard?.writeText(url).then(
    () => window.showToast?.("Presentation link copied to clipboard!", "success"),
    () => window.showToast?.("Could not copy the link.", "error")
  );
};

async function init() {
  const session = await requireUser({ role: "any" });
  if (!session) return;
  userId = session.user.id;
  if (session.profile?.role === "admin" && id) {
    location.replace(`admin-request.html?id=${encodeURIComponent(id)}`);
    return;
  }

  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    box.innerHTML = `
      <div class="empty">
        <h3>Invalid Request Link</h3>
        <p class="muted">No valid presentation request ID was provided.</p>
        <a href="dashboard.html" class="btn primary" style="margin-top:16px;">Return to Dashboard</a>
      </div>`;
    return;
  }

  await loadRequestDetails();

  channel = supabase
    .channel(`request-${id}-channel`)
    .on("postgres_changes", { event: "*", schema: "public", table: "requests", filter: `id=eq.${id}` }, () => loadRequestDetails())
    .subscribe();
  window.addEventListener("pagehide", () => channel && supabase.removeChannel(channel));
}

async function loadRequestDetails() {
  try {
    const { data, error } = await supabase.from("requests").select("*").eq("id", id).maybeSingle();
    if (error) throw error;

    // RLS already hides other people's requests; this is a second, user-facing guard.
    if (!data || data.user_id !== userId) {
      box.innerHTML = `
        <div class="empty">
          <div class="empty-icon">🔒</div>
          <h3>Request Not Found</h3>
          <p class="muted">This request does not exist or you do not have permission to view it.</p>
          <a href="dashboard.html" class="btn primary" style="margin-top:16px;">Return to Dashboard</a>
        </div>`;
      return;
    }

    const status = data.status || "open";
    const info = statusInfo(status);
    const step2 = ["in-progress", "ready", "completed"].includes(status);
    const step3 = ["ready", "completed"].includes(status);

    const dot = (on, color, n) => `<div style="width:32px; height:32px; border-radius:50%; background:${on ? color : 'var(--paper)'}; border:2px solid ${on ? color : 'var(--line)'}; color:${on ? '#fff' : 'var(--muted)'}; display:grid; place-items:center; margin:0 auto 8px; font-weight:700; font-size:0.85rem;">${on ? "✓" : n}</div>`;

    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:16px; margin-bottom: 24px;">
        <div>
          <span class="eyebrow">PRESENTATION REQUEST STATUS</span>
          <h1 style="font-size: 2.2rem; margin-top: 4px;">${escapeHtml(data.topic)}</h1>
          <div style="display:flex; gap:8px; margin-top: 10px; flex-wrap:wrap;">
            <span class="pill" style="background:var(--teal-light); color:var(--teal-dark); font-weight:700;">${escapeHtml(data.subject)}</span>
            <span class="pill">${escapeHtml(data.class_name)}</span>
            <span class="pill">${escapeHtml(data.board)}</span>
          </div>
        </div>
        <span class="badge ${escapeHtml(status)}" style="font-size: 0.95rem; padding: 6px 16px;">
          <span class="badge-dot"></span>Status: ${escapeHtml(info.label)}
        </span>
      </div>

      <div style="background: var(--soft); border-radius: var(--radius-md); padding: 24px; margin-bottom: 28px; border: 1px solid var(--line);">
        <div style="display: flex; justify-content: space-between;">
          <div style="text-align:center; flex:1;">${dot(true, "var(--teal)", "1")}<strong style="font-size:0.85rem; display:block;">Submitted</strong><small class="muted" style="font-size:0.75rem;">Request in queue</small></div>
          <div style="text-align:center; flex:1;">${dot(step2, "var(--teal)", "2")}<strong style="font-size:0.85rem; display:block;">Designing</strong><small class="muted" style="font-size:0.75rem;">Student team drafting</small></div>
          <div style="text-align:center; flex:1;">${dot(step3, "var(--emerald)", "3")}<strong style="font-size:0.85rem; display:block; color:${step3 ? 'var(--emerald)' : 'inherit'};">Ready</strong><small class="muted" style="font-size:0.75rem;">Available to download</small></div>
        </div>
      </div>

      ${data.deliverable_url ? `
        <div class="deliverable-box">
          <div>
            <span class="eyebrow" style="color:var(--status-ready-text);">SLIDE DECK READY FOR DOWNLOAD</span>
            <h3 style="margin-top:2px;">Your completed presentation is ready!</h3>
            <p class="muted" style="font-size: 0.9rem; margin-top: 4px;">Created by the Adhyayan volunteer team in editable format (.pptx / Google Slides).</p>
            ${data.admin_notes ? `<p style="font-size:0.9rem; margin-top:8px; white-space:pre-wrap;"><strong>Note from the team:</strong> ${escapeHtml(data.admin_notes)}</p>` : ""}
          </div>
          <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
            <button type="button" class="btn primary" data-download="x">📥 Open / Download Slides</button>
            ${isExternalLink(data.deliverable_url) ? `<button type="button" class="btn secondary sm" id="copyLinkBtn">📋 Copy Link</button>` : ""}
          </div>
        </div>` : `
        <div class="advisory-box">
          <div class="advisory-icon">⏳</div>
          <div>
            <strong>In Preparation Queue:</strong>
            <p class="muted" style="font-size: 0.88rem; margin-top: 2px;">Our volunteer team is working on your deck. When it is finished, a download button will appear right here.</p>
          </div>
        </div>`}

      <h3 style="margin: 28px 0 16px;">Request Specification</h3>
      <div class="summary-card">
        ${row("Educator Name", escapeHtml(data.teacher_name))}
        ${row("Class & Board", `${escapeHtml(data.class_name)} • ${escapeHtml(data.board)}`)}
        ${row("Subject & Topic", `${escapeHtml(data.subject)} — ${escapeHtml(data.topic)}`)}
        ${row("Date Needed By", `${escapeHtml(formatDate(data.needed_by))} ${data.preferred_time ? "(" + escapeHtml(data.preferred_time) + ")" : ""}`)}
        ${row("Language", escapeHtml(data.language || "English"))}
        ${row("Expected Duration", escapeHtml(data.duration || "20–30 minutes"))}
        ${row("Delivery Channel", escapeHtml(data.delivery || "Email"))}
        ${data.assigned_to ? row("Assigned Volunteer", escapeHtml(data.assigned_to)) : ""}
        ${row("Syllabus Notes / Focus", escapeHtml(data.notes || "No special notes provided"), "max-width: 60%;")}
      </div>`;

    bindDownloadButtons(box, () => data.deliverable_url);
    document.getElementById("copyLinkBtn")?.addEventListener("click", () => window.copyDeliverable(data.deliverable_url));
  } catch (err) {
    console.error("Load request details error", err);
    box.innerHTML = errorState("We couldn't load this request", friendlyError(err), "retryLoad");
    document.getElementById("retryLoad")?.addEventListener("click", loadRequestDetails);
  }
}

function row(label, valueHtml, style = "") {
  return `<div class="summary-row"><span class="summary-label">${label}</span><span class="summary-value" style="${style}">${valueHtml}</span></div>`;
}

init();
