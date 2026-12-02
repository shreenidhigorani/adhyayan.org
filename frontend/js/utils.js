/** Small shared helpers used by several pages. */

export function escapeHtml(value = "") {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  }[c]));
}

/** Allow only http(s) URLs inside href attributes. */
export function safeHref(url) {
  return /^https?:\/\//i.test(String(url || "")) ? escapeHtml(url) : "#";
}

/** Single source of truth for request statuses (matches the database check constraint). */
export const STATUS = {
  open:          { label: "Open",        teacherLabel: "Request Received",       progress: "25%",  emoji: "🟡" },
  "in-progress": { label: "In Progress", teacherLabel: "Student Team Designing", progress: "60%",  emoji: "🔵" },
  ready:         { label: "Ready",       teacherLabel: "Ready for Download",     progress: "95%",  emoji: "🟢" },
  completed:     { label: "Completed",   teacherLabel: "Completed",              progress: "100%", emoji: "🟣" },
};
export const statusInfo = (s) => STATUS[s] || STATUS.open;

/** Local-date YYYY-MM-DD (toISOString would shift the day for users ahead of UTC, e.g. India). */
export function localISODate(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function formatDate(value) {
  if (!value) return "—";
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" });
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** At least 8 characters with a letter and a number. */
export function passwordProblem(pw) {
  if (pw.length < 8) return "Password must be at least 8 characters long.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain at least one letter and one number.";
  return "";
}

export function errorState(title, detail, retryId) {
  return `
    <div class="empty" role="alert">
      <div class="empty-icon">⚠️</div>
      <h3>${escapeHtml(title)}</h3>
      <p class="muted">${escapeHtml(detail)}</p>
      ${retryId ? `<button type="button" class="btn secondary sm" id="${retryId}" style="margin-top:14px;">Try again</button>` : ""}
    </div>`;
}

/** Map low-level network/DB failures to friendly text. */
export function friendlyError(err) {
  const m = String(err?.message || err || "");
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(m)) {
    return "We could not reach the server. Please check your internet connection and try again.";
  }
  if (/jwt expired|invalid jwt/i.test(m)) return "Your session expired. Please log in again.";
  return m || "Something went wrong. Please try again.";
}
