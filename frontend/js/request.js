import { supabase, onAuthStateChanged, getUserProfile, BACKEND_URL } from "./supabase.js";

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
  dateInput.min = new Date().toISOString().split("T")[0];
  dateInput.value = defaultDate.toISOString().split("T")[0];
}

// 1. Auth Listener & Profile Pre-filling
onAuthStateChanged(async (user) => {
  if (!user) {
    if (window.showToast) {
      window.showToast("Please log in or register to submit a request.", "warning");
    }
    setTimeout(() => {
      window.location.href = "login.html?redirect=request.html";
    }, 1500);
    return;
  }

  currentUser = user;

  // Attempt to pre-fill teacher's name from Supabase user profile
  try {
    const profile = await getUserProfile(user.id);
    if (profile && profile.name) {
      const nameInput = document.getElementById("teacherName");
      if (nameInput && !nameInput.value) {
        nameInput.value = profile.name;
      }
    }
  } catch (e) {
    console.warn("Could not prefill user profile", e);
  }

  loadDraft();
});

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

  const targetDate = new Date(dateInput.value);
  const today = new Date();
  const diffDays = Math.ceil((targetDate - today) / (1000 * 60 * 60 * 24));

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
  localStorage.setItem("adhyayan_request_draft", JSON.stringify(draft));
}

function loadDraft() {
  try {
    const saved = localStorage.getItem("adhyayan_request_draft");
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

// 7. Form Submission to Supabase & Automated Email Service
form?.addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!currentUser) {
    if (window.showToast) window.showToast("Please log in before submitting.", "error");
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = `⏳ Submitting to Queue…`;
  if (msg) msg.textContent = "Submitting your presentation request…";

  const requestPayload = {
    userId: currentUser.id,
    teacherName: document.getElementById("teacherName").value.trim(),
    teacherEmail: currentUser.email,
    className: document.getElementById("className").value.trim(),
    board: document.getElementById("board").value,
    subject: document.getElementById("subject").value.trim(),
    topic: document.getElementById("topic").value.trim(),
    language: document.getElementById("language").value.trim(),
    neededBy: document.getElementById("neededBy").value,
    preferredTime: document.getElementById("preferredTime").value,
    duration: document.getElementById("duration").value,
    delivery: document.getElementById("delivery").value,
    notes: document.getElementById("notes").value.trim()
  };

  try {
    let newRequestId = null;

    // Try backend API first to trigger automated emails
    try {
  const { data: { session }, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError || !session) {
    throw new Error("You are not logged in. Please log in again.");
  }

  const accessToken = session.access_token;

  const res = await fetch(`${BACKEND_URL}/requests`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${accessToken}`
    },
    body: JSON.stringify(requestPayload)
  });
      const resJson = await res.json();
      if (res.ok && resJson.id) {
        newRequestId = resJson.id;
      }
    } catch (apiErr) {
      console.warn("Backend API not reachable, inserting directly via Supabase client", apiErr);
    }

    // Direct Supabase insert fallback if backend API was offline
    if (!newRequestId) {
      const { data, error } = await supabase
        .from("requests")
        .insert([{
          user_id: currentUser.id,
          teacher_name: requestPayload.teacherName,
          teacher_email: requestPayload.teacherEmail,
          class_name: requestPayload.className,
          board: requestPayload.board,
          subject: requestPayload.subject,
          topic: requestPayload.topic,
          language: requestPayload.language,
          needed_by: requestPayload.neededBy,
          preferred_time: requestPayload.preferredTime || null,
          duration: requestPayload.duration,
          delivery: requestPayload.delivery,
          notes: requestPayload.notes || null,
          status: "open"
        }])
        .select()
        .single();

      if (error) throw error;
      newRequestId = data.id;
    }

    localStorage.removeItem("adhyayan_request_draft");
    
    if (window.showToast) {
      window.showToast("Request submitted successfully! Confirmation email sent.", "success");
    }

    setTimeout(() => {
      location.href = "request-details.html?id=" + newRequestId;
    }, 1200);

  } catch (err) {
    console.error("Submit error", err);
    submitBtn.disabled = false;
    submitBtn.innerHTML = `🚀 Submit Request`;
    if (msg) msg.textContent = "Error: " + err.message;
    if (window.showToast) window.showToast("Submission failed: " + err.message, "error");
  }
});