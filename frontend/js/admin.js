/** Admin / volunteer dashboard: the queue of all requests. */

import { supabase, requireUser, signOutUser, onAuthStateChanged, apiFetch, apiErrorMessage } from "./supabase.js";
import { escapeHtml, statusInfo, STATUS, formatDate, errorState, friendlyError } from "./utils.js";

const list = document.getElementById("adminList");
const filterTabs = document.querySelectorAll("#adminFilterTabs .filter-tab");
const searchInput = document.getElementById("adminSearchInput");
const exportBtn = document.getElementById("exportCsvBtn");

let allRequests = [];
let activeFilter = "all";
let searchTerm = "";

// Quick status change from the list (admin-only on the server; no email is sent from here).
window.updateRequestStatus = async function (id, newStatus, selectEl) {
  const previous = allRequests.find((r) => r.id === id)?.status || "open";
  selectEl.disabled = true;
  try {
    const res = await apiFetch(`/requests/${encodeURIComponent(id)}/status`, { method: "PATCH", json: { status: newStatus } });
    if (!res.ok) throw new Error(apiErrorMessage(res));
    window.showToast?.(`Request marked as "${statusInfo(newStatus).label}"`, "success");
    await fetchAdminQueue();
  } catch (err) {
    console.error("Failed to update status", err);
    selectEl.value = previous;
    window.showToast?.("Failed to update: " + friendlyError(err), "error");
  } finally {
    selectEl.disabled = false;
  }
};

async function init() {
  const session = await requireUser({ role: "admin", loginPage: "admin-login.html" });
  if (!session) return;

  await fetchAdminQueue();

  const channel = supabase
    .channel("admin-requests-channel")
    .on("postgres_changes", { event: "*", schema: "public", table: "requests" }, () => fetchAdminQueue())
    .subscribe();
  window.addEventListener("pagehide", () => supabase.removeChannel(channel));

  onAuthStateChanged((u) => { if (!u) window.location.replace("admin-login.html"); });
}

async function fetchAdminQueue() {
  try {
    const { data, error } = await supabase.from("requests").select("*").order("created_at", { ascending: false });
    if (error) throw error;

    allRequests = (data || []).map((d) => ({
      id: d.id, teacherName: d.teacher_name, teacherEmail: d.teacher_email, className: d.class_name,
      board: d.board, subject: d.subject, topic: d.topic, language: d.language, neededBy: d.needed_by,
      preferredTime: d.preferred_time, duration: d.duration, delivery: d.delivery, status: d.status,
      deliverableUrl: d.deliverable_url, notes: d.notes, adminNotes: d.admin_notes,
      assignedTo: d.assigned_to, createdAt: d.created_at,
    }));
    updateMetrics();
    renderRequests();
  } catch (err) {
    console.error("Admin fetch error:", err);
    list.innerHTML = errorState("Error loading the volunteer queue", friendlyError(err), "retryLoad");
    document.getElementById("retryLoad")?.addEventListener("click", fetchAdminQueue);
  }
}

function updateMetrics() {
  const count = (fn) => allRequests.filter(fn).length;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set("total", allRequests.length);
  set("open", count((d) => (d.status || "open") === "open"));
  set("inProgress", count((d) => d.status === "in-progress"));
  set("ready", count((d) => d.status === "ready" || d.status === "completed"));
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

// ---- CSV export (Blob download; guards against spreadsheet formula injection)
function csvCell(value) {
  let v = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
  return `"${v.replace(/"/g, '""')}"`;
}

exportBtn?.addEventListener("click", () => {
  if (allRequests.length === 0) {
    window.showToast?.("No requests to export.", "warning");
    return;
  }
  const headers = ["ID", "Teacher Name", "Teacher Email", "Grade", "Board", "Subject", "Topic", "Language", "Needed By", "Duration", "Delivery", "Status", "Assigned To", "Notes"];
  const rows = allRequests.map((r) => [r.id, r.teacherName, r.teacherEmail, r.className, r.board, r.subject, r.topic,
    r.language, r.neededBy, r.duration, r.delivery, r.status || "open", r.assignedTo, r.notes].map(csvCell).join(","));
  const csv = "﻿" + [headers.map(csvCell).join(","), ...rows].join("\r\n");

  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `adhyayan_requests_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  window.showToast?.("Exported requests to CSV.", "success");
});

function renderRequests() {
  let filtered = allRequests;
  if (activeFilter !== "all") filtered = filtered.filter((d) => (d.status || "open") === activeFilter);
  if (searchTerm) {
    filtered = filtered.filter((d) =>
      [d.topic, d.teacherName, d.teacherEmail, d.subject, d.className, d.assignedTo]
        .some((f) => (f || "").toLowerCase().includes(searchTerm)));
  }

  if (filtered.length === 0) {
    const none = allRequests.length === 0;
    list.innerHTML = `
      <div class="empty">
        <div class="empty-icon">📋</div>
        <h3>${none ? "No requests yet" : "No requests matching filters"}</h3>
        <p class="muted">${none ? "New educator requests will appear here." : "No presentation requests match your search or tab filter."}</p>
      </div>`;
    return;
  }

  list.innerHTML = filtered.map((d) => {
    const status = d.status || "open";
    const options = Object.entries(STATUS)
      .map(([value, s]) => `<option value="${value}" ${status === value ? "selected" : ""}>${s.emoji} ${escapeHtml(s.label)}</option>`)
      .join("");
    return `
      <div class="request-card" style="grid-template-columns: 1.5fr 1fr auto;">
        <div class="request-main">
          <div style="display:flex; gap:8px; align-items:center; margin-bottom: 6px; flex-wrap: wrap;">
            <span class="pill" style="background:var(--teal-light); color:var(--teal-dark); font-weight:700;">${escapeHtml(d.subject)}</span>
            <span class="pill">${escapeHtml(d.className)}</span>
            <span class="pill">${escapeHtml(d.board)}</span>
            <span class="pill">Delivery: ${escapeHtml(d.delivery || "Email")}</span>
            ${d.assignedTo ? `<span class="pill">👩‍💻 ${escapeHtml(d.assignedTo)}</span>` : ""}
          </div>
          <h4>${escapeHtml(d.topic)}</h4>
          <small>👤 <strong>${escapeHtml(d.teacherName)}</strong> (${escapeHtml(d.teacherEmail)}) • 📅 Due: <strong>${escapeHtml(formatDate(d.neededBy))}</strong></small>
        </div>
        <div>
          <label for="st-${escapeHtml(d.id)}" style="margin:0; font-size:0.8rem; color:var(--muted); margin-bottom:4px; display:block;">Quick Status Update:</label>
          <select id="st-${escapeHtml(d.id)}" style="margin:0; padding:8px 12px; font-size:0.88rem;" onchange="updateRequestStatus('${escapeHtml(d.id)}', this.value, this)">${options}</select>
        </div>
        <div class="request-actions">
          <a href="admin-request.html?id=${encodeURIComponent(d.id)}" class="btn primary sm">Manage & Upload PPT →</a>
        </div>
      </div>`;
  }).join("");
}

document.getElementById("logout")?.addEventListener("click", async () => {
  await signOutUser();
  location.href = "admin-login.html";
});

init();
