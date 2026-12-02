/** Teacher dashboard: lists the signed-in teacher's own requests. */

import { supabase, requireUser, onAuthStateChanged } from "./supabase.js";
import { escapeHtml, statusInfo, formatDate, errorState, friendlyError } from "./utils.js";
import { bindDownloadButtons } from "./deliverables.js";

const list = document.getElementById("requestList");
const filterTabs = document.querySelectorAll(".filter-tab");
const searchInput = document.getElementById("searchInput");

let allRequests = [];
let activeFilter = "all";
let searchTerm = "";
let currentUserId = null;
let channel = null;

async function init() {
  const session = await requireUser({ role: "teacher" });
  if (!session) return;
  const { user, profile } = session;
  currentUserId = user.id;

  const title = document.getElementById("welcomeTitle");
  if (title && profile?.name) title.textContent = `Welcome, ${profile.name}`;

  await fetchTeacherRequests();

  // Live updates (requires the table to be in the supabase_realtime publication — see schema.sql)
  channel = supabase
    .channel(`teacher-requests-${user.id}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "requests", filter: `user_id=eq.${user.id}` },
      () => fetchTeacherRequests())
    .subscribe();

  window.addEventListener("pagehide", () => channel && supabase.removeChannel(channel));

  // Signed out in another tab -> leave the page
  onAuthStateChanged((u) => { if (!u) window.location.replace("login.html"); });
}

async function fetchTeacherRequests() {
  try {
    const { data, error } = await supabase
      .from("requests")
      .select("id, topic, subject, class_name, board, needed_by, language, status, deliverable_url, created_at")
      .eq("user_id", currentUserId)
      .order("created_at", { ascending: false });
    if (error) throw error;

    allRequests = (data || []).map((r) => ({
      id: r.id, topic: r.topic, subject: r.subject, className: r.class_name, board: r.board,
      neededBy: r.needed_by, language: r.language, status: r.status,
      deliverableUrl: r.deliverable_url, createdAt: r.created_at,
    }));
    updateMetrics();
    renderRequests();
  } catch (err) {
    console.error("Error fetching requests:", err);
    if (list) {
      list.innerHTML = errorState("We couldn't load your requests", friendlyError(err), "retryLoad");
      document.getElementById("retryLoad")?.addEventListener("click", fetchTeacherRequests);
    }
  }
}

function updateMetrics() {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set("statTotal", allRequests.length);
  set("statProgress", allRequests.filter((r) => r.status === "in-progress" || r.status === "open").length);
  set("statReady", allRequests.filter((r) => r.status === "ready" || r.status === "completed").length);
  set("countAll", allRequests.length);
}

filterTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    filterTabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    activeFilter = tab.dataset.filter || "all";
    renderRequests();
  });
});

searchInput?.addEventListener("input", (e) => {
  searchTerm = e.target.value.toLowerCase().trim();
  renderRequests();
});

function renderRequests() {
  if (!list) return;

  let filtered = allRequests;
  if (activeFilter !== "all") filtered = filtered.filter((r) => (r.status || "open") === activeFilter);
  if (searchTerm) {
    filtered = filtered.filter((r) =>
      [r.topic, r.subject, r.className, r.board].some((f) => (f || "").toLowerCase().includes(searchTerm)));
  }

  if (filtered.length === 0) {
    const filtering = searchTerm || activeFilter !== "all";
    list.innerHTML = `
      <div class="empty">
        <div class="empty-icon">📂</div>
        <h3>${filtering ? "No matching requests" : "No requests yet"}</h3>
        <p class="muted">${filtering ? "Try adjusting your search or status filter." : "You haven't requested any visual presentations yet."}</p>
        ${filtering ? "" : '<a href="request.html" class="btn primary" style="margin-top:16px;">Request Your First Presentation</a>'}
      </div>`;
    return;
  }

  list.innerHTML = filtered.map((item) => {
    const status = item.status || "open";
    const info = statusInfo(status);
    return `
      <div class="request-card">
        <div class="request-main">
          <div style="display:flex; gap:8px; align-items:center; margin-bottom: 6px; flex-wrap: wrap;">
            <span class="pill" style="background:var(--teal-light); color:var(--teal-dark); font-weight:700;">${escapeHtml(item.subject)}</span>
            <span class="pill">${escapeHtml(item.className)}</span>
            <span class="pill">${escapeHtml(item.board)}</span>
          </div>
          <h4>${escapeHtml(item.topic)}</h4>
          <small>📅 Needed by <strong>${escapeHtml(formatDate(item.neededBy))}</strong> • Language: ${escapeHtml(item.language || "English")}</small>
        </div>

        <div style="min-width: 180px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 8px; flex-wrap: wrap;">
            <span class="badge ${escapeHtml(status)}"><span class="badge-dot"></span>${escapeHtml(info.label)}</span>
            <span class="muted" style="font-size: 0.78rem;">${escapeHtml(info.teacherLabel)}</span>
          </div>
          <div class="tracker-bar" role="progressbar" aria-label="Progress" aria-valuenow="${parseInt(info.progress, 10)}" aria-valuemin="0" aria-valuemax="100">
            <div class="tracker-fill" style="width: ${info.progress};"></div>
          </div>
        </div>

        <div class="request-actions">
          ${item.deliverableUrl ? `<button type="button" data-download="${escapeHtml(item.id)}" class="btn primary sm" style="background: var(--status-ready-text);">📥 Download PPT</button>` : ""}
          <a href="request-details.html?id=${encodeURIComponent(item.id)}" class="btn secondary sm">View Details →</a>
        </div>
      </div>`;
  }).join("");

  bindDownloadButtons(list, (id) => allRequests.find((r) => r.id === id)?.deliverableUrl);
}

init();
