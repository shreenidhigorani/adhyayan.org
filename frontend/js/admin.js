import { supabase, onAuthStateChanged, getUserProfile } from "./supabase.js";

const list = document.getElementById("adminList");
const filterTabs = document.querySelectorAll("#adminFilterTabs .filter-tab");
const searchInput = document.getElementById("adminSearchInput");
const exportBtn = document.getElementById("exportCsvBtn");

let allRequests = [];
let activeFilter = "all";
let searchTerm = "";

// Quick status updater attached to window
window.updateRequestStatus = async function(id, newStatus, selectEl) {
  try {
    selectEl.disabled = true;
    const { error } = await supabase
      .from("requests")
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) throw error;

    selectEl.disabled = false;
    if (window.showToast) window.showToast(`Request marked as "${newStatus}"`, "success");
    await fetchAdminQueue();
  } catch (err) {
    selectEl.disabled = false;
    console.error("Failed to update status", err);
    if (window.showToast) window.showToast("Failed to update: " + err.message, "error");
  }
};

onAuthStateChanged(async (user) => {
  if (!user) {
    location.href = "admin-login.html";
    return;
  }

  // Admin permission verification
  try {
    const profile = await getUserProfile(user.id);
    if (!profile || profile.role !== "admin") {
      if (window.showToast) window.showToast("Access denied: Admin credentials required.", "error");
      await supabase.auth.signOut();
      setTimeout(() => location.href = "admin-login.html", 1000);
      return;
    }
  } catch (err) {
    console.error("Auth check error", err);
    location.href = "admin-login.html";
    return;
  }

  // Initial fetch
  await fetchAdminQueue();

  // Subscribe to real-time database updates for all requests
  const adminChannel = supabase
  .channel("admin-requests-channel")
  .on(
    "postgres_changes",
    {
      event: "*",
      schema: "public",
      table: "requests"
    },
    () => {
      console.log("Request changed — refreshing admin queue.");
      fetchAdminQueue();
    }
  );

adminChannel.subscribe((status) => {
  console.log("Admin realtime status:", status);
});
});

async function fetchAdminQueue() {
  try {
    const { data, error } = await supabase
      .from("requests")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    allRequests = (data || []).map(d => ({
      id: d.id,
      teacherName: d.teacher_name,
      teacherEmail: d.teacher_email,
      className: d.class_name,
      board: d.board,
      subject: d.subject,
      topic: d.topic,
      language: d.language,
      neededBy: d.needed_by,
      preferredTime: d.preferred_time,
      duration: d.duration,
      delivery: d.delivery,
      status: d.status,
      deliverableUrl: d.deliverable_url,
      notes: d.notes,
      adminNotes: d.admin_notes,
      createdAt: d.created_at
    }));

    updateMetrics();
    renderRequests();

  } catch (err) {
    console.error("Admin fetch error:", err);
    if (list) {
      list.innerHTML = `
        <div class="empty">
          <div class="empty-icon">⚠️</div>
          <h3>Error loading volunteer queue</h3>
          <p class="muted">${safe(err.message)}</p>
        </div>
      `;
    }
  }
}

// Update Metrics Counters
function updateMetrics() {
  const total = allRequests.length;
  const openCount = allRequests.filter(d => (d.status || "open") === "open").length;
  const progressCount = allRequests.filter(d => d.status === "in-progress").length;
  const readyCount = allRequests.filter(d => d.status === "ready" || d.status === "completed").length;

  document.getElementById("total").textContent = total;
  document.getElementById("open").textContent = openCount;
  const progEl = document.getElementById("inProgress");
  if (progEl) progEl.textContent = progressCount;
  document.getElementById("ready").textContent = readyCount;
}

// Filter Tabs & Search Event Listeners
filterTabs.forEach(tab => {
  tab.addEventListener("click", () => {
    filterTabs.forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    activeFilter = tab.dataset.filter || "all";
    renderRequests();
  });
});

searchInput?.addEventListener("input", (e) => {
  searchTerm = e.target.value.toLowerCase().trim();
  renderRequests();
});

// CSV Export for Student Volunteer Operations
exportBtn?.addEventListener("click", () => {
  if (allRequests.length === 0) {
    if (window.showToast) window.showToast("No requests to export.", "warning");
    return;
  }

  const headers = ["ID", "Teacher Name", "Teacher Email", "Grade", "Board", "Subject", "Topic", "Language", "Needed By", "Duration", "Delivery", "Status", "Notes", "Deliverable URL"];
  const rows = allRequests.map(r => [
    `"${r.id}"`,
    `"${(r.teacherName || '').replace(/"/g, '""')}"`,
    `"${(r.teacherEmail || '').replace(/"/g, '""')}"`,
    `"${(r.className || '').replace(/"/g, '""')}"`,
    `"${(r.board || '').replace(/"/g, '""')}"`,
    `"${(r.subject || '').replace(/"/g, '""')}"`,
    `"${(r.topic || '').replace(/"/g, '""')}"`,
    `"${(r.language || '').replace(/"/g, '""')}"`,
    `"${(r.neededBy || '').replace(/"/g, '""')}"`,
    `"${(r.duration || '').replace(/"/g, '""')}"`,
    `"${(r.delivery || '').replace(/"/g, '""')}"`,
    `"${(r.status || 'open')}"`,
    `"${(r.notes || '').replace(/"/g, '""')}"`,
    `"${(r.deliverableUrl || '').replace(/"/g, '""')}"`
  ]);

  const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `adhyayan_requests_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();

  if (window.showToast) window.showToast("Exported requests to CSV successfully!", "success");
});

// Render Admin Request Cards
function renderRequests() {
  if (!list) return;

  let filtered = allRequests;

  if (activeFilter !== "all") {
    filtered = filtered.filter(d => (d.status || "open") === activeFilter);
  }

  if (searchTerm) {
    filtered = filtered.filter(d => {
      const topic = (d.topic || "").toLowerCase();
      const teacher = (d.teacherName || "").toLowerCase();
      const email = (d.teacherEmail || "").toLowerCase();
      const subject = (d.subject || "").toLowerCase();
      const className = (d.className || "").toLowerCase();
      return topic.includes(searchTerm) || teacher.includes(searchTerm) || email.includes(searchTerm) || subject.includes(searchTerm) || className.includes(searchTerm);
    });
  }

  if (filtered.length === 0) {
    list.innerHTML = `
      <div class="empty">
        <div class="empty-icon">📋</div>
        <h3>No requests matching filters</h3>
        <p class="muted">No presentation requests match your search query or tab filter.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = filtered.map(d => {
    const status = d.status || "open";

    return `
      <div class="request-card" style="grid-template-columns: 1.5fr 1fr auto;">
        <div class="request-main">
          <div style="display:flex; gap:8px; align-items:center; margin-bottom: 6px; flex-wrap: wrap;">
            <span class="pill" style="background:var(--teal-light); color:var(--teal-dark); font-weight:700;">${safe(d.subject)}</span>
            <span class="pill">${safe(d.className)}</span>
            <span class="pill">${safe(d.board)}</span>
            <span class="pill">Delivery: ${safe(d.delivery || "Email")}</span>
          </div>
          <h4>${safe(d.topic)}</h4>
          <small>
            👤 <strong>${safe(d.teacherName)}</strong> (${safe(d.teacherEmail)}) • 📅 Due: <strong>${safe(d.neededBy)}</strong>
          </small>
        </div>

        <div>
          <label style="margin:0; font-size:0.8rem; color:var(--muted); margin-bottom:4px; display:block;">Quick Status Update:</label>
          <select style="margin:0; padding:8px 12px; font-size:0.88rem;" onchange="updateRequestStatus('${d.id}', this.value, this)">
            <option value="open" ${status === "open" ? "selected" : ""}>🟡 Open / Unassigned</option>
            <option value="in-progress" ${status === "in-progress" ? "selected" : ""}>🔵 In Progress (Designing)</option>
            <option value="ready" ${status === "ready" ? "selected" : ""}>🟢 Ready (Link Attached)</option>
            <option value="completed" ${status === "completed" ? "selected" : ""}>🟣 Completed</option>
          </select>
        </div>

        <div class="request-actions">
          <a href="admin-request.html?id=${d.id}" class="btn primary sm">
            Manage & Upload PPT →
          </a>
        </div>
      </div>
    `;
  }).join("");
}

// Logout Handler
document.getElementById("logout")?.addEventListener("click", () => {
  supabase.auth.signOut().then(() => {
    location.href = "admin-login.html";
  });
});

function safe(v = "") {
  return String(v).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[c]));
}