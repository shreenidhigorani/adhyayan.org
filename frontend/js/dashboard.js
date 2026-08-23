import { supabase, onAuthStateChanged, getUserProfile } from "./supabase.js";

const list = document.getElementById("requestList");
const filterTabs = document.querySelectorAll(".filter-tab");
const searchInput = document.getElementById("searchInput");

let allRequests = [];
let activeFilter = "all";
let searchTerm = "";

onAuthStateChanged(async (user) => {
  if (!user) {
    location.href = "login.html?redirect=dashboard.html";
    return;
  }

  // Dashboard Logout
document.getElementById("dashboardLogout")?.addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();

  if (error) {
    console.error("Logout error:", error);
    if (window.showToast) {
      window.showToast("Could not log out. Please try again.", "error");
    }
    return;
  }

  window.location.href = "login.html";
}); 

  // Pre-load user profile name for header
  try {
    const profile = await getUserProfile(user.id);
    console.log("AUTH USER:", user.id, user.email);
    console.log("PROFILE:", profile);
    if (profile && profile.name) {
      const title = document.getElementById("welcomeTitle");
      if (title) title.textContent = `Welcome, ${profile.name}`;
    }
  } catch (e) {
    console.warn("Could not fetch user name", e);
  }

  // Initial fetch of teacher's requests
  await fetchTeacherRequests(user.id);

  // Subscribe to real-time database changes using Supabase Channels
  // Subscribe to real-time database changes using Supabase Channels
const teacherChannel = supabase
  .channel(`teacher-requests-${user.id}`)
  .on(
    "postgres_changes",
    {
      event: "*",
      schema: "public",
      table: "requests",
      filter: `user_id=eq.${user.id}`
    },
    () => {
      console.log("Request updated — refreshing teacher dashboard.");
      fetchTeacherRequests(user.id);
    }
  );

teacherChannel.subscribe((status) => {
  console.log("Teacher realtime status:", status);
});
});

async function fetchTeacherRequests(userId) {
  try {
    const { data, error } = await supabase
      .from("requests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) throw error;

    allRequests = (data || []).map(r => ({
      id: r.id,
      topic: r.topic,
      subject: r.subject,
      className: r.class_name,
      board: r.board,
      neededBy: r.needed_by,
      language: r.language,
      status: r.status,
      deliverableUrl: r.deliverable_url,
      createdAt: r.created_at
    }));

    updateMetrics();
    renderRequests();

  } catch (err) {
    console.error("Error fetching requests:", err);
    if (list) {
      list.innerHTML = `
        <div class="empty">
          <div class="empty-icon">⚠️</div>
          <h3>Error loading requests</h3>
          <p class="muted">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }
}

// Update Metric Counters
function updateMetrics() {
  const total = allRequests.length;
  const inProgress = allRequests.filter(r => r.status === "in-progress").length;
  const ready = allRequests.filter(r => r.status === "ready" || r.status === "completed").length;

  const statTotal = document.getElementById("statTotal");
  const statProgress = document.getElementById("statProgress");
  const statReady = document.getElementById("statReady");
  const countAll = document.getElementById("countAll");

  if (statTotal) statTotal.textContent = total;
  if (statProgress) statProgress.textContent = inProgress;
  if (statReady) statReady.textContent = ready;
  if (countAll) countAll.textContent = total;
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

// Render Filtered Requests
function renderRequests() {
  if (!list) return;

  let filtered = allRequests;

  // Filter by status tab
  if (activeFilter !== "all") {
    filtered = filtered.filter(r => (r.status || "open") === activeFilter);
  }

  // Filter by search query
  if (searchTerm) {
    filtered = filtered.filter(r => {
      const topic = (r.topic || "").toLowerCase();
      const subject = (r.subject || "").toLowerCase();
      const className = (r.className || "").toLowerCase();
      const board = (r.board || "").toLowerCase();
      return topic.includes(searchTerm) || subject.includes(searchTerm) || className.includes(searchTerm) || board.includes(searchTerm);
    });
  }

  if (filtered.length === 0) {
    list.innerHTML = `
      <div class="empty">
        <div class="empty-icon">📂</div>
        <h3>No matching requests found</h3>
        <p class="muted">${searchTerm || activeFilter !== 'all' ? 'Try adjusting your search query or status filter.' : 'You haven\'t requested any visual presentations yet.'}</p>
        ${!searchTerm && activeFilter === 'all' ? '<a href="request.html" class="btn primary" style="margin-top:16px;">Request Your First Presentation</a>' : ''}
      </div>
    `;
    return;
  }

  list.innerHTML = filtered.map(item => {
    const status = item.status || "open";
    let progressWidth = "25%";
    let statusLabel = "Request Received";

    if (status === "in-progress") {
      progressWidth = "60%";
      statusLabel = "Student Team Designing";
    } else if (status === "ready") {
      progressWidth = "95%";
      statusLabel = "Ready for Download";
    } else if (status === "completed") {
      progressWidth = "100%";
      statusLabel = "Completed";
    }

    return `
      <div class="request-card">
        <div class="request-main">
          <div style="display:flex; gap:8px; align-items:center; margin-bottom: 6px; flex-wrap: wrap;">
            <span class="pill" style="background:var(--teal-light); color:var(--teal-dark); font-weight:700;">${escapeHtml(item.subject || "Subject")}</span>
            <span class="pill">${escapeHtml(item.className || "Class")}</span>
            <span class="pill">${escapeHtml(item.board || "CBSE")}</span>
          </div>
          <h4>${escapeHtml(item.topic || "Untitled Topic")}</h4>
          <small>
            📅 Needed by <strong>${escapeHtml(item.neededBy || "Flexible")}</strong> • Language: ${escapeHtml(item.language || "English")}
          </small>
        </div>

        <div style="min-width: 180px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <span class="badge ${status}">
              <span class="badge-dot"></span>
              ${status}
            </span>
            <span class="muted" style="font-size: 0.78rem;">${statusLabel}</span>
          </div>
          <div class="tracker-bar">
            <div class="tracker-fill" style="width: ${progressWidth};"></div>
          </div>
        </div>

        <div class="request-actions">
          ${item.deliverableUrl ? `
            <a href="${escapeHtml(item.deliverableUrl)}" target="_blank" rel="noopener noreferrer" class="btn primary sm" style="background: var(--status-ready-text);">
              📥 Download PPT
            </a>
          ` : ''}
          <a href="request-details.html?id=${item.id}" class="btn secondary sm">
            View Details →
          </a>
        </div>
      </div>
    `;
  }).join("");
}

function escapeHtml(v = "") {
  return String(v).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[c]));
}

document.getElementById("logout")?.addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();

  if (error) {
    console.error("Logout error:", error);

    if (window.showToast) {
      window.showToast("Could not log out. Please try again.", "error");
    }

    return;
  }

  location.href = "login.html";
});