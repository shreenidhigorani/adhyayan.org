/** Admin: manage one request — status, assignment, notes, upload / link a presentation, delete. */

import { supabase, requireUser, apiFetch, apiErrorMessage, ApiNetworkError } from "./supabase.js";
import { escapeHtml, STATUS, formatDate, errorState, friendlyError } from "./utils.js";
import { resolveDeliverable, storagePathOf } from "./deliverables.js";

const id = new URLSearchParams(location.search).get("id");
const box = document.getElementById("adminDetails");

const ALLOWED_EXT = [".pptx", ".ppt", ".pdf"];
const MAX_BYTES = 50 * 1024 * 1024;

let selectedFile = null;
let channel = null;
let editing = false; // don't re-render while an admin is typing

async function init() {
  const session = await requireUser({ role: "admin", loginPage: "admin-login.html" });
  if (!session) return;

  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    box.innerHTML = `
      <div class="empty">
        <h3>Invalid Request</h3>
        <p class="muted">No valid presentation ID was provided.</p>
        <a href="admin-dashboard.html" class="btn primary" style="margin-top:16px;">Return to Queue</a>
      </div>`;
    return;
  }

  await loadAdminRequest();

  channel = supabase
    .channel(`admin-req-${id}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "requests", filter: `id=eq.${id}` }, () => {
      if (!editing) loadAdminRequest();
    })
    .subscribe();
  window.addEventListener("pagehide", () => channel && supabase.removeChannel(channel));
}

function validateFile(file) {
  const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) return "Only .pptx, .ppt and .pdf files are allowed.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_BYTES) return "File is too large (maximum 50 MB).";
  return "";
}

async function loadAdminRequest() {
  try {
    const { data, error } = await supabase.from("requests").select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) {
      box.innerHTML = `
        <div class="empty">
          <div class="empty-icon">❌</div>
          <h3>Request Not Found</h3>
          <p class="muted">This presentation request does not exist (it may have been deleted).</p>
          <a href="admin-dashboard.html" class="btn primary" style="margin-top:16px;">Return to Queue</a>
        </div>`;
      return;
    }
    render(data);
  } catch (err) {
    console.error("Load admin request error", err);
    box.innerHTML = errorState("We couldn't load this request", friendlyError(err), "retryLoad");
    document.getElementById("retryLoad")?.addEventListener("click", loadAdminRequest);
  }
}

function render(data) {
  const status = data.status || "open";
  const deliverableUrl = data.deliverable_url || "";
  const statusOptions = Object.entries(STATUS)
    .map(([v, s]) => `<option value="${v}" ${status === v ? "selected" : ""}>${s.emoji} ${escapeHtml(s.label)}</option>`)
    .join("");
  const waText = encodeURIComponent(
    `Hello ${data.teacher_name}! Your Adhyayan presentation on "${data.topic}" is ready. Log in to download it: ${location.origin}/request-details.html?id=${data.id}\n— Adhyayan Student Team`);

  box.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:14px; margin-bottom: 24px;">
      <div>
        <span class="eyebrow">MANAGE PRESENTATION REQUEST</span>
        <h1 style="font-size: 2.1rem; margin-top: 4px;">${escapeHtml(data.topic)}</h1>
        <div style="display:flex; gap:8px; margin-top: 8px; flex-wrap:wrap;">
          <span class="pill" style="background:var(--teal-light); color:var(--teal-dark); font-weight:700;">${escapeHtml(data.subject)}</span>
          <span class="pill">${escapeHtml(data.class_name)}</span>
          <span class="pill">${escapeHtml(data.board)}</span>
        </div>
      </div>
      <span class="badge ${escapeHtml(status)}" style="font-size: 0.95rem; padding: 6px 16px;"><span class="badge-dot"></span>Status: ${escapeHtml((STATUS[status] || STATUS.open).label)}</span>
    </div>

    <div class="summary-card" style="margin-bottom: 28px;">
      ${row("Educator Name", escapeHtml(data.teacher_name))}
      ${row("Teacher Email", `<a href="mailto:${escapeHtml(data.teacher_email)}">${escapeHtml(data.teacher_email)}</a>`)}
      ${row("Needed Date & Time", `<strong>${escapeHtml(formatDate(data.needed_by))}</strong> ${data.preferred_time ? "at " + escapeHtml(data.preferred_time) : ""}`)}
      ${row("Language & Duration", `${escapeHtml(data.language || "English")} • ${escapeHtml(data.duration || "20–30 mins")}`)}
      ${row("Preferred Delivery", escapeHtml(data.delivery || "Email"))}
      ${row("Educator Notes / Syllabus", escapeHtml(data.notes || "None provided"), "max-width: 60%;")}
    </div>

    <div style="background:#fff; border:1px solid var(--line); border-radius: var(--radius-lg); padding: 24px; margin-bottom: 28px;">
      <span class="eyebrow">PRESENTATION DELIVERABLE UPLOAD</span>
      <h2 style="margin: 4px 0 10px; font-size:1.25rem;">Upload Finished Slide Deck (.pptx, .ppt, .pdf)</h2>
      <p class="muted" style="font-size: 0.88rem; margin-bottom: 16px;">
        The file is stored privately. Only this educator and admins can download it. Uploading marks the request <strong>Ready</strong> and emails the educator.
      </p>
      <div class="upload-dropzone" id="dropZone" role="button" tabindex="0" aria-label="Choose a presentation file to upload">
        <div class="upload-icon" aria-hidden="true">📊</div>
        <strong style="font-size: 1.05rem; display:block;">Click to choose a file or drag &amp; drop here</strong>
        <span class="muted" style="font-size: 0.84rem; display:block; margin-top: 4px;">PowerPoint (.pptx, .ppt) or PDF — max 50 MB</span>
        <input type="file" id="pptFileInput" accept=".pptx,.ppt,.pdf" style="display: none;">
      </div>
      <div id="filePreview" style="display:none; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; background:var(--soft); padding:12px 18px; border-radius:var(--radius-md); margin-top:12px;">
        <div><strong id="selectedFileName" style="font-size:0.92rem;"></strong><small id="selectedFileSize" class="muted" style="display:block;"></small></div>
        <button type="button" class="btn primary sm" id="uploadBtn">🚀 Upload &amp; Notify Teacher</button>
      </div>
      <div class="progress-bar-container" id="uploadProgress"><div class="progress-bar-fill" id="progressFill"></div></div>
      ${deliverableUrl ? `<div style="margin-top:14px;"><button type="button" class="btn secondary sm" id="previewCurrentBtn">👁️ Open current deliverable</button></div>` : ""}
    </div>

    <h2 style="margin-bottom: 16px; font-size:1.3rem;">Volunteer Team Controls</h2>
    <div class="grid2">
      <label>Pipeline Status
        <select id="adminStatus">${statusOptions}</select>
      </label>
      <label>Assigned Volunteer <span class="help">(student designer)</span>
        <input id="adminAssignedTo" type="text" maxlength="120" placeholder="e.g. Aryan" value="${escapeHtml(data.assigned_to || "")}">
      </label>
    </div>
    <label>Deliverable Link <span class="help">(set automatically on upload, or paste a Google Drive / Slides link)</span>
      <input id="adminDeliverableUrl" type="text" inputmode="url" placeholder="https://…" value="${escapeHtml(deliverableUrl)}">
    </label>
    <label>Notes for the educator &amp; team <span class="help">(shown to the educator on their request page and in the ready email)</span>
      <textarea id="adminNotesInput" rows="3" maxlength="2000" placeholder="e.g. Designed by Aryan. Formulas verified.">${escapeHtml(data.admin_notes || "")}</textarea>
    </label>
    <label style="display:flex; align-items:center; gap:10px; font-weight:500;">
      <input type="checkbox" id="notifyTeacher" style="width:auto; margin:0;"> Email the educator about this update
    </label>

    <div style="display:flex; gap:12px; align-items:center; margin-top: 14px; flex-wrap:wrap;">
      <button id="saveBtn" class="btn secondary" type="button">💾 Save Changes</button>
      <button id="deleteBtn" class="btn sm" type="button" style="background:#fef2f2; color:#b91c1c; border:1px solid #fecaca;">🗑️ Delete Request</button>
    </div>
    <p id="adminMsg" class="message" role="status" aria-live="polite" style="margin-top:12px;"></p>

    <div style="margin-top: 36px; padding: 24px; background: var(--soft); border-radius: var(--radius-lg); border: 1px solid var(--line);">
      <span class="eyebrow">QUICK CONTACT</span>
      <h3 style="margin: 4px 0 10px; font-size:1.1rem;">Reach the educator directly</h3>
      <div style="display:flex; gap:12px; flex-wrap:wrap;">
        <a href="mailto:${escapeHtml(data.teacher_email)}?subject=${encodeURIComponent(`Adhyayan: your presentation on "${data.topic}"`)}" class="btn secondary sm">📧 Compose Email</a>
        <a href="https://api.whatsapp.com/send?text=${waText}" class="btn secondary sm" target="_blank" rel="noopener noreferrer">💬 WhatsApp Message</a>
      </div>
    </div>`;

  wireUpload();
  wireControls(data);
}

function row(label, valueHtml, style = "") {
  return `<div class="summary-row"><span class="summary-label">${label}</span><span class="summary-value" style="${style}">${valueHtml}</span></div>`;
}

function setAdminMsg(text) {
  const el = document.getElementById("adminMsg");
  if (el) el.textContent = text || "";
}

function wireUpload() {
  const fileInput = document.getElementById("pptFileInput");
  const dropZone = document.getElementById("dropZone");
  const filePreview = document.getElementById("filePreview");
  const uploadBtn = document.getElementById("uploadBtn");
  selectedFile = null;

  const choose = (file) => {
    const problem = validateFile(file);
    if (problem) {
      window.showToast?.(problem, "error");
      return;
    }
    selectedFile = file;
    document.getElementById("selectedFileName").textContent = file.name;
    document.getElementById("selectedFileSize").textContent = `${(file.size / (1024 * 1024)).toFixed(2)} MB`;
    filePreview.style.display = "flex";
    editing = true;
  };

  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
  fileInput.addEventListener("change", (e) => e.target.files?.[0] && choose(e.target.files[0]));
  dropZone.addEventListener("dragover", (e) => { e.preventDefault(); dropZone.classList.add("dragover"); });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer.files?.[0]) choose(e.dataTransfer.files[0]);
  });

  document.getElementById("previewCurrentBtn")?.addEventListener("click", async () => {
    const current = document.getElementById("adminDeliverableUrl").value.trim();
    const result = await resolveDeliverable(current, { download: false });
    if (result.error) return window.showToast?.(result.error, "error");
    window.open(result.url, "_blank", "noopener,noreferrer");
  });

  uploadBtn.addEventListener("click", async () => {
    if (!selectedFile) return;
    const fill = document.getElementById("progressFill");
    const bar = document.getElementById("uploadProgress");

    uploadBtn.disabled = true;
    uploadBtn.textContent = "Uploading…";
    bar.style.display = "block";
    fill.style.width = "35%";
    setAdminMsg("");

    try {
      const form = new FormData();
      form.append("file", selectedFile);
      form.append("adminNotes", document.getElementById("adminNotesInput").value.trim());
      form.append("notifyTeacher", "true");

      const res = await apiFetch(`/requests/${encodeURIComponent(id)}/upload`, { method: "POST", formData: form });
      if (!res.ok) throw new Error(apiErrorMessage(res, "Upload failed."));

      fill.style.width = "100%";
      const mailOk = res.data?.email?.sent;
      window.showToast?.(
        mailOk ? "Presentation uploaded and the educator was notified by email."
               : "Presentation uploaded. The email could not be sent — " + (res.data?.email?.reason || "please notify the educator manually."),
        mailOk ? "success" : "warning", 7000);
      editing = false;
      setTimeout(loadAdminRequest, 800);
    } catch (err) {
      console.error("Upload error:", err);
      uploadBtn.disabled = false;
      uploadBtn.textContent = "🚀 Upload & Notify Teacher";
      bar.style.display = "none";
      const text = err instanceof ApiNetworkError ? err.message : friendlyError(err);
      setAdminMsg("Upload failed: " + text);
      window.showToast?.("Upload failed: " + text, "error");
    }
  });
}

function wireControls(data) {
  ["adminStatus", "adminAssignedTo", "adminDeliverableUrl", "adminNotesInput"].forEach((fid) =>
    document.getElementById(fid)?.addEventListener("input", () => { editing = true; }));

  document.getElementById("saveBtn").addEventListener("click", async () => {
    const btn = document.getElementById("saveBtn");
    const payload = {
      status: document.getElementById("adminStatus").value,
      assignedTo: document.getElementById("adminAssignedTo").value.trim(),
      deliverableUrl: document.getElementById("adminDeliverableUrl").value.trim(),
      adminNotes: document.getElementById("adminNotesInput").value.trim(),
      notifyTeacher: document.getElementById("notifyTeacher").checked,
    };

    if (payload.deliverableUrl && !/^https?:\/\//i.test(payload.deliverableUrl) && !storagePathOf(payload.deliverableUrl)) {
      return setAdminMsg("The deliverable link must start with https://");
    }

    btn.disabled = true;
    btn.textContent = "Saving…";
    setAdminMsg("");
    try {
      const res = await apiFetch(`/requests/${encodeURIComponent(id)}/status`, { method: "PATCH", json: payload });
      if (!res.ok) throw new Error(apiErrorMessage(res, "Could not save changes."));

      let text = "Changes saved.";
      let type = "success";
      if (payload.notifyTeacher) {
        if (res.data?.email?.sent) text += " The educator was notified by email.";
        else { text += " The email could not be sent: " + (res.data?.email?.reason || "unknown reason."); type = "warning"; }
      }
      window.showToast?.(text, type, 6000);
      editing = false;
      await loadAdminRequest();
    } catch (err) {
      console.error("Save error:", err);
      const text = friendlyError(err);
      setAdminMsg("Save failed: " + text);
      window.showToast?.("Save failed: " + text, "error");
      btn.disabled = false;
      btn.textContent = "💾 Save Changes";
    }
  });

  document.getElementById("deleteBtn").addEventListener("click", async () => {
    if (!confirm(`Delete the request "${data.topic}" from ${data.teacher_name}? This cannot be undone. (Uploaded files are kept in Storage.)`)) return;
    try {
      const res = await apiFetch(`/requests/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(apiErrorMessage(res, "Could not delete the request."));
      window.showToast?.("Request deleted.", "success");
      setTimeout(() => location.replace("admin-dashboard.html"), 700);
    } catch (err) {
      window.showToast?.("Delete failed: " + friendlyError(err), "error");
    }
  });
}

init();
