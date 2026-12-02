import { supabase, requireUser, apiFetch, apiErrorMessage, ApiNetworkError } from "./supabase.js";
import { localISODate, friendlyError } from "./utils.js";

// Global quick subject selector helper
window.selectSubject = function(subjectName) {
  const input = document.getElementById("subject");
  if (input) {
    input.value = subjectName;
    saveDraft();
  }
};

let currentStep = 1;
const totalSteps = 4;
let currentUser = null;

const form = document.getElementById("requestForm");
const msg = document.getElementById("message");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const submitBtn = document.getElementById("submitBtn");
const stepIndicator = document.getElementById("wizardStepIndicator");
const progressBar = document.getElementById("progressBar");

// Initialize default date (5 days ahead)
const dateInput = document.getElementById("neededBy");
if (dateInput) {
  const defaultDate = new Date();
  defaultDate.setDate(defaultDate.getDate() + 5);
  dateInput.min = localISODate();
  dateInput.value = localISODate(defaultDate);
}

// 1. Auth guard & profile pre-filling
const draftKey = () => `adhyayan_request_draft_${currentUser?.id || "anon"}`;

(async function init() {
  const session = await requireUser({ role: "teacher" });
  if (!session) return;
  currentUser = session.user;

  const nameInput = document.getElementById("teacherName");
  if (session.profile?.name && nameInput && !nameInput.value) nameInput.value = session.profile.name;

  loadDraft();
})();

// 2. Chip / Pill Radio Sync
document.querySelectorAll("input[name='gradeChip']").forEach(radio => {
  radio.addEventListener("change", (e) => {
    const customClass = document.getElementById("className");
    if (customClass) customClass.value = e.target.value;
    saveDraft();
  });
});

document.querySelectorAll("input[name='boardChip']").forEach(radio => {
  radio.addEventListener("change", (e) => {
    const boardSelect = document.getElementById("board");
    if (boardSelect) boardSelect.value = e.target.value;
    saveDraft();
  });
});

// 3. Turnaround Date Checker
dateInput?.addEventListener("change", () => {
  checkTurnaroundNotice();
  saveDraft();
});

function checkTurnaroundNotice() {
  const noticeBox = document.getElementById("turnaroundNotice");
  const noticeText = document.getElementById("turnaroundText");
  if (!dateInput || !noticeBox || !noticeText) return;

  if (!dateInput.value) return;
  const [y, m, d] = dateInput.value.split("-").map(Number);
  const now = new Date();
  const diffDays = Math.round((new Date(y, m - 1, d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);

  if (diffDays < 3) {
    noticeBox.className = "advisory-box warning";
    noticeText.innerHTML = `⚠️ <strong>Short notice (${diffDays} days):</strong> Our student team will do their absolute best to expedite your slide deck, but high volume may affect turnaround.`;
  } else {
    noticeBox.className = "advisory-box";
    noticeText.innerHTML = `✅ <strong>Optimal Notice (${diffDays} days):</strong> Perfect! Our student team has sufficient time to prepare high-depth custom diagrams.`;
  }
}

// 4. Wizard Step Navigation
nextBtn?.addEventListener("click", () => {
  if (validateStep(currentStep)) {
    goToStep(currentStep + 1);
  }
});

prevBtn?.addEventListener("click", () => {
  if (currentStep > 1) {
    goToStep(currentStep - 1);
  }
});

function goToStep(step) {
  if (step < 1 || step > totalSteps) return;

  // Update panes
  document.querySelectorAll(".wizard-step-pane").forEach((pane, idx) => {
    pane.classList.toggle("active", idx + 1 === step);
  });

  // Update nodes
  for (let i = 1; i <= totalSteps; i++) {
    const node = document.getElementById(`stepNode${i}`);
    if (node) {
      node.classList.toggle("active", i === step);
      node.classList.toggle("completed", i < step);
    }
  }

  // Update progress bar
  const progressPercent = ((step - 1) / (totalSteps - 1)) * 100;
  if (progressBar) progressBar.style.width = `${progressPercent}%`;

  currentStep = step;
  if (stepIndicator) stepIndicator.textContent = `Step ${step} of ${totalSteps}`;

  // Update Buttons
  if (prevBtn) prevBtn.style.visibility = step === 1 ? "hidden" : "visible";

  if (step === totalSteps) {
    if (nextBtn) nextBtn.style.display = "none";
    if (submitBtn) submitBtn.style.display = "inline-flex";
    populateReviewSummary();
  } else {
    if (nextBtn) nextBtn.style.display = "inline-flex";
    if (submitBtn) submitBtn.style.display = "none";
  }

  window.scrollTo({ top: form.offsetTop - 100, behavior: "smooth" });
}

function validateStep(step) {
  if (step === 1) {
    const name = document.getElementById("teacherName")?.value.trim();
    const className = document.getElementById("className")?.value.trim();
    if (!name) {
      if (window.showToast) window.showToast("Please enter your name.", "warning");
      document.getElementById("teacherName")?.focus();
      return false;
    }
    if (!className) {
      if (window.showToast) window.showToast("Please specify the class or grade.", "warning");
      document.getElementById("className")?.focus();
      return false;
    }
    return true;
  }

  if (step === 2) {
    const subject = document.getElementById("subject")?.value.trim();
    const topic = document.getElementById("topic")?.value.trim();
    const lang = document.getElementById("language")?.value.trim();

    if (!subject) {
      if (window.showToast) window.showToast("Please enter the subject.", "warning");
      document.getElementById("subject")?.focus();
      return false;
    }
    if (!topic) {
      if (window.showToast) window.showToast("Please enter the topic title.", "warning");
      document.getElementById("topic")?.focus();
      return false;
    }
    if (!lang) {
      if (window.showToast) window.showToast("Please enter preferred language.", "warning");
      document.getElementById("language")?.focus();
      return false;
    }
    return true;
  }

  if (step === 3) {
    const date = document.getElementById("neededBy")?.value;
    if (!date) {
      if (window.showToast) window.showToast("Please select the date needed by.", "warning");
      document.getElementById("neededBy")?.focus();
      return false;
    }
    if (date < localISODate()) {
      if (window.showToast) window.showToast("The needed-by date cannot be in the past.", "warning");
      document.getElementById("neededBy")?.focus();
      return false;
    }
    return true;
  }

  return true;
}

// 5. Populate Review Summary
function populateReviewSummary() {
  const getVal = (id) => document.getElementById(id)?.value.trim() || "—";

  document.getElementById("revTeacher").textContent = getVal("teacherName");
  document.getElementById("revClassBoard").textContent = `${getVal("className")} (${getVal("board")})`;
  document.getElementById("revSubjectTopic").textContent = `${getVal("subject")} — ${getVal("topic")}`;
  document.getElementById("revLanguage").textContent = getVal("language");
  document.getElementById("revDate").textContent = `${getVal("neededBy")} ${getVal("preferredTime") ? 'at ' + getVal("preferredTime") : ''}`;
  document.getElementById("revDelivery").textContent = `${getVal("duration")} • Via ${getVal("delivery")}`;
  document.getElementById("revNotes").textContent = getVal("notes") || "None specified";
}

// 6. Draft Storage (localStorage)
function saveDraft() {
  const draft = {
    teacherName: document.getElementById("teacherName")?.value || "",
    className: document.getElementById("className")?.value || "",
    board: document.getElementById("board")?.value || "CBSE",
    subject: document.getElementById("subject")?.value || "",
    topic: document.getElementById("topic")?.value || "",
    language: document.getElementById("language")?.value || "English",
    neededBy: document.getElementById("neededBy")?.value || "",
    preferredTime: document.getElementById("preferredTime")?.value || "",
    duration: document.getElementById("duration")?.value || "20–30 minutes",
    delivery: document.getElementById("delivery")?.value || "Email",
    notes: document.getElementById("notes")?.value || ""
  };
  try { localStorage.setItem(draftKey(), JSON.stringify(draft)); } catch { /* storage unavailable */ }
}

function loadDraft() {
  try {
    const saved = localStorage.getItem(draftKey());
    if (!saved) return;
    const draft = JSON.parse(saved);

    if (draft.teacherName && !document.getElementById("teacherName").value) document.getElementById("teacherName").value = draft.teacherName;
    if (draft.className) document.getElementById("className").value = draft.className;
    if (draft.board) {
      document.getElementById("board").value = draft.board;
      const r = document.querySelector(`input[name='boardChip'][value='${draft.board}']`);
      if (r) r.checked = true;
    }
    if (draft.subject) document.getElementById("subject").value = draft.subject;
    if (draft.topic) document.getElementById("topic").value = draft.topic;
    if (draft.language) document.getElementById("language").value = draft.language;
    if (draft.neededBy) document.getElementById("neededBy").value = draft.neededBy;
    if (draft.preferredTime) document.getElementById("preferredTime").value = draft.preferredTime;
    if (draft.duration) document.getElementById("duration").value = draft.duration;
    if (draft.delivery) document.getElementById("delivery").value = draft.delivery;
    if (draft.notes) document.getElementById("notes").value = draft.notes;

    checkTurnaroundNotice();
  } catch (e) {
    console.warn("Could not load draft", e);
  }
}

// Auto-save on inputs
form?.querySelectorAll("input, select, textarea").forEach(el => {
  el.addEventListener("input", saveDraft);
  el.addEventListener("change", saveDraft);
});

// 7. Form submission
let isSubmitting = false;

form?.addEventListener("submit", async (e) => {
  e.preventDefault();

  // Pressing Enter on an earlier step must move forward, not submit a half-filled form.
  if (currentStep < totalSteps) {
    if (validateStep(currentStep)) goToStep(currentStep + 1);
    return;
  }
  for (let step = 1; step < totalSteps; step++) {
    if (!validateStep(step)) { goToStep(step); return; }
  }

  if (isSubmitting) return;
  if (!currentUser) {
    window.showToast?.("Please log in before submitting.", "error");
    return;
  }

  isSubmitting = true;
  submitBtn.disabled = true;
  submitBtn.textContent = "⏳ Submitting to Queue…";
  if (msg) msg.textContent = "Submitting your presentation request…";

  const val = (id) => document.getElementById(id).value.trim();
  const payload = {
    teacherName: val("teacherName"),
    className: val("className"),
    board: document.getElementById("board").value,
    subject: val("subject"),
    topic: val("topic"),
    language: val("language"),
    neededBy: val("neededBy"),
    preferredTime: val("preferredTime"),
    duration: document.getElementById("duration").value,
    delivery: document.getElementById("delivery").value,
    notes: val("notes"),
  };

  try {
    let requestId = null;
    let emailNote = "";

    try {
      const res = await apiFetch("/requests", { method: "POST", json: payload });
      if (res.ok && res.data?.id) {
        requestId = res.data.id;
        const sent = res.data.emails?.confirmation?.sent;
        emailNote = sent ? " A confirmation email is on its way." : " (Email notifications are currently unavailable, but your request is saved.)";
      } else if (res.status === 409 && res.data?.id) {
        requestId = res.data.id; // already submitted a moment ago — just open it
      } else {
        throw new Error(apiErrorMessage(res));
      }
    } catch (apiErr) {
      if (!(apiErr instanceof ApiNetworkError)) throw apiErr;

      // The Adhyayan server is unreachable: save directly. Row Level Security still protects the data.
      console.warn("Backend unreachable — saving directly to Supabase.", apiErr);
      const { data, error } = await supabase
        .from("requests")
        .insert([{
          user_id: currentUser.id,
          teacher_name: payload.teacherName,
          teacher_email: currentUser.email,
          class_name: payload.className,
          board: payload.board,
          subject: payload.subject,
          topic: payload.topic,
          language: payload.language,
          needed_by: payload.neededBy,
          preferred_time: payload.preferredTime || null,
          duration: payload.duration,
          delivery: payload.delivery,
          notes: payload.notes || null,
          status: "open",
        }])
        .select("id")
        .single();
      if (error) throw error;
      requestId = data.id;
      emailNote = " (Email notifications could not be sent right now, but your request is saved.)";
    }

    try { localStorage.removeItem(draftKey()); } catch { /* ignore */ }
    window.showToast?.("Request submitted successfully!" + emailNote, "success", 6000);
    setTimeout(() => { location.href = "request-details.html?id=" + encodeURIComponent(requestId); }, 1200);
  } catch (err) {
    console.error("Submit error", err);
    isSubmitting = false;
    submitBtn.disabled = false;
    submitBtn.textContent = "🚀 Submit Request";
    const text = friendlyError(err);
    if (msg) msg.textContent = "Error: " + text;
    window.showToast?.("Submission failed: " + text, "error");
  }
});
