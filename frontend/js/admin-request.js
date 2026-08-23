import { supabase, onAuthStateChanged, getUserProfile, BACKEND_URL } from "./supabase.js";

const id = new URLSearchParams(location.search).get("id");
const box = document.getElementById("adminDetails");

let selectedFile = null;

onAuthStateChanged(async (user) => {
  if (!user) {
    location.href = "admin-login.html";
    return;
  }

  // Admin permission verification
  try {
    const profile = await getUserProfile(user.id);
    if (!profile || profile.role !== "admin") {
      location.href = "admin-login.html";
      return;
    }
  } catch (err) {
    location.href = "admin-login.html";
    return;
  }

  if (!id) {
    box.innerHTML = `
      <div class="empty">
        <h3>Invalid Request</h3>
        <p class="muted">No presentation ID provided.</p>
        <a href="admin-dashboard.html" class="btn primary" style="margin-top:16px;">Return to Queue</a>
      </div>
    `;
    return;
  }

  await loadAdminRequest();

  // Subscribe to real-time updates on this request
  supabase
    .channel(`admin-req-${id}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "requests",
        filter: `id=eq.${id}`
      },
      () => {
        loadAdminRequest();
      }
    )
    .subscribe();
});

async function loadAdminRequest() {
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
          <p class="muted">This presentation request does not exist in Supabase.</p>
          <a href="admin-dashboard.html" class="btn primary" style="margin-top:16px;">Return to Queue</a>
        </div>
      `;
      return;
    }

    const status = data.status || "open";
    const deliverableUrl = data.deliverable_url || "";
    const adminNotes = data.admin_notes || "";

    // Generate pre-filled dispatch messages
    const teacherName = data.teacher_name || "Educator";
    const topic = data.topic || "Presentation";
    const emailSubject = encodeURIComponent(`Adhyayan: Your presentation on "${topic}" is ready!`);
    const emailBody = encodeURIComponent(
      `Dear ${teacherName},\n\n` +
      `We are pleased to share that our student volunteer team has prepared your custom presentation on "${topic}" for ${data.class_name} (${data.board}).\n\n` +
      `You can download your editable slides here:\n${deliverableUrl || "[Download link attached]"}\n\n` +
      `Thank you for empowering your classroom with visual learning!\n\n` +
      `Warm regards,\nAdhyayan Student Volunteer Team\nhttps://adhyayan.org`
    );

    const waMessage = encodeURIComponent(
      `Hello ${teacherName}! 👋 Your Adhyayan presentation on "${topic}" is ready! 🎓\n\n` +
      `Download your editable slides here: ${deliverableUrl || "[Slide Link]"}\n\n` +
      `Best wishes for your upcoming lesson!\n— Adhyayan Student Team`
    );

    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:14px; margin-bottom: 24px;">
        <div>
          <span class="eyebrow">MANAGE PRESENTATION REQUEST</span>
          <h1 style="font-size: 2.1rem; margin-top: 4px;">${safe(data.topic)}</h1>
          <div style="display:flex; gap:8px; margin-top: 8px; flex-wrap:wrap;">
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

      <!-- Educator & Request Details Card -->
      <div class="summary-card" style="margin-bottom: 28px;">
        <div class="summary-row">
          <span class="summary-label">Educator Name</span>
          <span class="summary-value">${safe(data.teacher_name)}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Teacher Email</span>
          <span class="summary-value"><a href="mailto:${safe(data.teacher_email)}">${safe(data.teacher_email)}</a></span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Needed Date & Time</span>
          <span class="summary-value"><strong>${safe(data.needed_by)}</strong> ${data.preferred_time ? 'at ' + safe(data.preferred_time) : ''}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Language & Duration</span>
          <span class="summary-value">${safe(data.language || 'English')} • ${safe(data.duration || '20–30 mins')}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Preferred Delivery</span>
          <span class="summary-value">${safe(data.delivery || 'Email')}</span>
        </div>
        <div class="summary-row">
          <span class="summary-label">Educator Notes / Syllabus</span>
          <span class="summary-value" style="max-width: 60%;">${safe(data.notes || 'None provided')}</span>
        </div>
      </div>

      <!-- PPT FILE UPLOAD SECTION -->
      <div style="background: #ffffff; border: 1px solid var(--line); border-radius: var(--radius-lg); padding: 24px; margin-bottom: 28px;">
        <span class="eyebrow">PRESENTATION DELIVERABLE UPLOAD</span>
        <h3 style="margin: 4px 0 10px;">Upload Finished Slide Deck (.pptx, .ppt, .pdf, .zip)</h3>
        <p class="muted" style="font-size: 0.88rem; margin-bottom: 16px;">
          Uploading a file will save it to Supabase Storage, set the download link, update the status to <strong>Ready</strong>, and automatically send an email to the educator.
        </p>

        <div class="upload-dropzone" id="dropZone" onclick="document.getElementById('pptFileInput').click()">
          <div class="upload-icon">📊</div>
          <strong style="font-size: 1.05rem; display:block;">Click to choose file or drag & drop here</strong>
          <span class="muted" style="font-size: 0.84rem; display:block; margin-top: 4px;">Supports Microsoft PowerPoint (.pptx), PDF, or ZIP (Max 50MB)</span>
          <input type="file" id="pptFileInput" accept=".pptx,.ppt,.pdf,.zip" style="display: none;">
        </div>

        <div id="filePreview" style="display:none; align-items:center; justify-content:space-between; background:var(--soft); padding:12px 18px; border-radius:var(--radius-md); margin-top:12px;">
          <div>
            <strong id="selectedFileName" style="font-size:0.92rem;">presentation.pptx</strong>
            <small id="selectedFileSize" class="muted" style="display:block;">2.4 MB</small>
          </div>
          <button type="button" class="btn primary sm" id="uploadBtn">
            🚀 Upload to Storage & Notify Teacher
          </button>
        </div>

        <div class="progress-bar-container" id="uploadProgress">
          <div class="progress-bar-fill" id="progressFill"></div>
        </div>
      </div>

      <!-- MANUAL CONTROLS & NOTES -->
      <h3 style="margin-bottom: 16px;">Volunteer Team Controls</h3>
      
      <div class="grid2">
        <label>
          Update Pipeline Status
          <select id="adminStatus">
            <option value="open" ${status === "open" ? "selected" : ""}>🟡 Open / Unassigned</option>
            <option value="in-progress" ${status === "in-progress" ? "selected" : ""}>🔵 In Progress (Student Designing)</option>
            <option value="ready" ${status === "ready" ? "selected" : ""}>🟢 Ready (Deliverable Attached)</option>
            <option value="completed" ${status === "completed" ? "selected" : ""}>🟣 Completed (Delivered to Teacher)</option>
          </select>
        </label>

        <label>
          Deliverable Download URL <span class="help">(Auto-filled on upload or enter Google Drive link)</span>
          <input id="adminDeliverableUrl" type="url" placeholder="https://..." value="${safe(deliverableUrl)}">
        </label>
      </div>

      <label>
        Internal Volunteer Notes <span class="help">(Assigned student designer, research notes)</span>
        <textarea id="adminNotesInput" rows="3" placeholder="e.g. Designed by Aryan. Formulas verified.">${safe(adminNotes)}</textarea>
      </label>

      <div style="display:flex; gap:12px; align-items:center; margin-top: 10px;">
        <button id="saveBtn" class="btn secondary">
          💾 Save Changes to Supabase
        </button>
      </div>

      <!-- Quick Dispatcher Section -->
      <div style="margin-top: 36px; padding: 24px; background: var(--soft); border-radius: var(--radius-lg); border: 1px solid var(--line);">
        <span class="eyebrow">ONE-CLICK DISPATCH</span>
        <h4 style="margin: 4px 0 10px;">Notify Educator via Delivery Channels</h4>
        <p class="muted" style="font-size: 0.88rem; margin-bottom: 16px;">
          Quickly launch pre-formatted notifications with presentation links.
        </p>

        <div style="display:flex; gap:12px; flex-wrap:wrap;">
          <a href="mailto:${safe(data.teacher_email)}?subject=${emailSubject}&body=${emailBody}" class="btn secondary sm" target="_blank">
            📧 Send Delivery Email
          </a>
          <a href="https://api.whatsapp.com/send?text=${waMessage}" class="btn secondary sm" target="_blank" style="color:#047857;">
            💬 Send via WhatsApp Web
          </a>
        </div>
      </div>
    `;

    // File Input & Drag and Drop Handlers
    const fileInput = document.getElementById("pptFileInput");
    const dropZone = document.getElementById("dropZone");
    const filePreview = document.getElementById("filePreview");
    const fileNameEl = document.getElementById("selectedFileName");
    const fileSizeEl = document.getElementById("selectedFileSize");
    const uploadBtn = document.getElementById("uploadBtn");

    fileInput?.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) {
        handleFileSelect(e.target.files[0]);
      }
    });

    dropZone?.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropZone.classList.add("dragover");
    });

    dropZone?.addEventListener("dragleave", () => {
      dropZone.classList.remove("dragover");
    });

    dropZone?.addEventListener("drop", (e) => {
      e.preventDefault();
      dropZone.classList.remove("dragover");
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFileSelect(e.dataTransfer.files[0]);
      }
    });

    function handleFileSelect(file) {
      selectedFile = file;
      fileNameEl.textContent = file.name;
      fileSizeEl.textContent = `${(file.size / (1024 * 1024)).toFixed(2)} MB`;
      filePreview.style.display = "flex";
    }

    // Upload Action Trigger
    uploadBtn?.addEventListener("click", async () => {
      if (!selectedFile) return;

      uploadBtn.disabled = true;
      uploadBtn.textContent = "Uploading to Storage…";
      const progressContainer = document.getElementById("uploadProgress");
      const progressFill = document.getElementById("progressFill");
      if (progressContainer) progressContainer.style.display = "block";
      if (progressFill) progressFill.style.width = "40%";

      try {
        let uploadedUrl = "";

        // 1. Attempt upload via backend API (which automatically triggers the email)
        try {
          const formData = new FormData();
          formData.append("file", selectedFile);
          formData.append("adminNotes", document.getElementById("adminNotesInput").value.trim());

          const res = await fetch(`${BACKEND_URL}/requests/${id}/upload`, {
            method: "POST",
            body: formData
          });
          const resJson = await res.json();
          if (res.ok && resJson.deliverableUrl) {
            uploadedUrl = resJson.deliverableUrl;
          }
        } catch (apiErr) {
          console.warn("Backend API upload route not reachable, uploading directly to Supabase Storage", apiErr);
        }

        // 2. Direct Supabase Storage upload fallback
        if (!uploadedUrl) {
          if (progressFill) progressFill.style.width = "70%";
          const storagePath = `${id}/${Date.now()}_${selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
          const { error: upErr } = await supabase.storage
            .from("presentations")
            .upload(storagePath, selectedFile, { upsert: true });

          if (upErr) throw upErr;

          const { data: publicData } = supabase.storage
            .from("presentations")
            .getPublicUrl(storagePath);

          uploadedUrl = publicData.publicUrl;

          // Update database row
          await supabase.from("requests").update({
            deliverable_url: uploadedUrl,
            admin_notes: document.getElementById("adminNotesInput").value.trim(),
            status: "ready",
            updated_at: new Date().toISOString()
          }).eq("id", id);
        }

        if (progressFill) progressFill.style.width = "100%";
        if (window.showToast) {
          window.showToast("Presentation uploaded successfully & teacher notified!", "success");
        }

        setTimeout(() => {
          loadAdminRequest();
        }, 1000);

      } catch (err) {
        console.error("Upload error:", err);
        uploadBtn.disabled = false;
        uploadBtn.textContent = "🚀 Upload to Storage & Notify Teacher";
        if (window.showToast) window.showToast("Upload failed: " + err.message, "error");
      }
    });

    // Manual Save Button
    document.getElementById("saveBtn")?.addEventListener("click", async () => {
      const newStatus = document.getElementById("adminStatus").value;
      const newUrl = document.getElementById("adminDeliverableUrl").value.trim();
      const newAdminNotes = document.getElementById("adminNotesInput").value.trim();

      const btn = document.getElementById("saveBtn");
      btn.disabled = true;
      btn.textContent = "Saving…";

      try {
        const { error: updErr } = await supabase
          .from("requests")
          .update({
            status: newStatus,
            deliverable_url: newUrl,
            admin_notes: newAdminNotes,
            updated_at: new Date().toISOString()
          })
          .eq("id", id);

        if (updErr) throw updErr;

        btn.disabled = false;
        btn.textContent = "💾 Save Changes to Supabase";
        if (window.showToast) window.showToast("Changes saved successfully to Supabase!", "success");
      } catch (err) {
        btn.disabled = false;
        btn.textContent = "💾 Save Changes to Supabase";
        if (window.showToast) window.showToast("Save failed: " + err.message, "error");
      }
    });

  } catch (err) {
    console.error("Load admin request error", err);
  }
}

function safe(v = "") {
  return String(v).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[c]));
}