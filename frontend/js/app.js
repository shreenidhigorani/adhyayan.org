/**
 * Adhyayan - Core Front-End Application Logic
 * Shared across all pages: dynamic navbar, footer, toast notifications, sample deck showcase modal.
 */

// 1. Toast Notification System
window.showToast = function(message, type = "info", duration = 4000) {
  let container = document.getElementById("toastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "toastContainer";
    container.setAttribute("role", "status");
    container.setAttribute("aria-live", "polite");
    document.body.appendChild(container);
  }

  const icons = {
    success: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    error: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`,
    warning: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#d97706" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
    info: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#4c7b74" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`
  };

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span>${icons[type] || icons.info}</span>
    <div style="flex:1;">${escapeHtml(message)}</div>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(10px)";
    setTimeout(() => toast.remove(), 300);
  }, duration);
};

// 2. Safe HTML Escaping
function escapeHtml(v = "") {
  return String(v).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[c]));
}

// 3. Navigation Bar & Drawer Rendering
const currentPage = window.location.pathname.split("/").pop() || "index.html";

// Logo: drop your file at frontend/assets/logo.png (square PNG/SVG works best).
// If the file is missing the original "A" tile is shown, so nothing ever looks broken.
const LOGO_SRC = "assets/logo.png";

function brandIcon(size) {
  const style = size ? ` style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.55)}px;"` : "";
  return `<span class="brand-icon"${style} aria-hidden="true"><span class="brand-letter">A</span><img class="brand-logo" src="${LOGO_SRC}" alt="" onload="this.parentNode.classList.add('has-logo')" onerror="this.remove()"></span>`;
}

// Cheap, SDK-free hint that a Supabase session exists (real checks happen on protected pages).
let hasSessionHint = false;
try {
  hasSessionHint = Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k));
} catch (e) { /* storage unavailable */ }

const navTemplate = `
<nav>
  <a class="brand" href="index.html" aria-label="Adhyayan home">
    ${brandIcon()}
    <span class="brand-text">Adhyayan</span>
    <span class="brand-badge">NGO</span>
  </a>

  <div class="links" id="primaryLinks">
    <a href="index.html" class="${currentPage === 'index.html' || currentPage === '' ? 'active' : ''}">Home</a>
    <a href="about.html" class="${currentPage === 'about.html' ? 'active' : ''}">About</a>
    <a href="how-it-works.html" class="${currentPage === 'how-it-works.html' ? 'active' : ''}">How It Works</a>
    <a href="educators.html" class="${currentPage === 'educators.html' ? 'active' : ''}">For Educators</a>
    <a href="faq.html" class="${currentPage === 'faq.html' ? 'active' : ''}">FAQ</a>
    <a href="contact.html" class="${currentPage === 'contact.html' ? 'active' : ''}">Contact</a>
  </div>

<div class="nav-actions">

  ${hasSessionHint
    ? `<a href="dashboard.html" class="btn sm secondary ${currentPage === 'dashboard.html' ? 'active' : ''}">My Dashboard</a>
  <button type="button" class="btn sm secondary" data-logout>Log out</button>`
    : `<a href="login.html" class="btn sm secondary ${currentPage === 'login.html' ? 'active' : ''}">Teacher Login</a>`}

  <a class="navcta" href="request.html">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
      Request PPT
    </a>
  </div>

  <button id="menu" type="button" aria-label="Toggle navigation menu" aria-expanded="false" aria-controls="mobileDrawer">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
  </button>
</nav>

<div class="mobile-drawer" id="mobileDrawer">
  <div class="mobile-menu">
    <a href="index.html" class="${currentPage === 'index.html' ? 'active' : ''}">Home</a>
    <a href="about.html" class="${currentPage === 'about.html' ? 'active' : ''}">About Us</a>
    <a href="how-it-works.html" class="${currentPage === 'how-it-works.html' ? 'active' : ''}">How It Works</a>
    <a href="educators.html" class="${currentPage === 'educators.html' ? 'active' : ''}">For Educators</a>
    <a href="faq.html" class="${currentPage === 'faq.html' ? 'active' : ''}">FAQ</a>
    <a href="contact.html" class="${currentPage === 'contact.html' ? 'active' : ''}">Contact Us</a>
    <hr style="border:0; border-top: 1px solid var(--line); margin: 8px 0;">
    <a href="dashboard.html">Educator Dashboard</a>
    ${hasSessionHint ? '<button type="button" data-logout>Log out</button>' : '<a href="login.html">Login / Register</a>'}
    <a href="request.html" class="btn primary" style="margin-top: 8px; color:#fff !important;">Request a Presentation</a>
  </div>
</div>
`;

// 4. Global Footer Rendering
const footerTemplate = `
<footer>
  <div class="footer-grid">
    <div class="footer-col">
      <a class="brand" href="index.html" style="margin-bottom: 14px;" aria-label="Adhyayan home">
        ${brandIcon()}
        <span class="brand-text">Adhyayan</span>
      </a>
      <p class="muted" style="font-size: 0.92rem; margin-top: 10px; line-height: 1.6;">
        A student-led educational initiative delivering beautifully structured visual presentations to empower teachers and ignite classroom curiosity.
      </p>
    </div>

    <div class="footer-col">
      <h5>Platform</h5>
      <ul>
        <li><a href="index.html">Home</a></li>
        <li><a href="how-it-works.html">How It Works</a></li>
        <li><a href="educators.html">Curriculum & Subjects</a></li>
        <li><a href="request.html">Request Presentation</a></li>
      </ul>
    </div>

    <div class="footer-col">
      <h5>Portals</h5>
      <ul>
        <li><a href="dashboard.html">Teacher Dashboard</a></li>
        <li><a href="login.html">Teacher Login</a></li>
        <li><a href="register.html">Teacher Sign Up</a></li>
        <li><a href="admin-login.html">Student Volunteer Portal</a></li>
      </ul>
    </div>

    <div class="footer-col">
      <h5>Organization</h5>
      <ul>
        <li><a href="about.html">About Adhyayan</a></li>
        <li><a href="faq.html">Frequently Asked Questions</a></li>
        <li><a href="contact.html">Contact & Feedback</a></li>
      </ul>
    </div>
  </div>

  <div class="footer-bottom">
    <div>© ${new Date().getFullYear()} Adhyayan Educational Initiative. Free resource for educators in need.</div>
    <div style="display: flex; gap: 16px;">
      <span>3–5 Day Turnaround</span>
      <span>•</span>
      <span>Basic → Adv Progression</span>
      <span>•</span>
      <span>100% Free</span>
    </div>
  </div>
</footer>
`;

const navTarget = document.getElementById("navbar");
if (navTarget) navTarget.insertAdjacentHTML("afterbegin", navTemplate);

const footTarget = document.getElementById("footer");
if (footTarget) footTarget.insertAdjacentHTML("afterbegin", footerTemplate);

// Accessibility: skip link + landmark id
const mainEl = document.querySelector("main");
if (mainEl) {
  mainEl.id = mainEl.id || "main";
  mainEl.setAttribute("tabindex", "-1");
  document.body.insertAdjacentHTML("afterbegin", `<a class="skip-link" href="#${mainEl.id}">Skip to main content</a>`);
}

// Mobile drawer
const menuBtn = document.getElementById("menu");
const mobileDrawer = document.getElementById("mobileDrawer");

function setDrawer(open) {
  if (!mobileDrawer || !menuBtn) return;
  mobileDrawer.classList.toggle("open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
}

if (menuBtn && mobileDrawer) {
  menuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setDrawer(!mobileDrawer.classList.contains("open"));
  });
  mobileDrawer.addEventListener("click", (e) => {
    if (e.target === mobileDrawer || e.target.closest("a")) setDrawer(false);
  });
  document.addEventListener("click", (e) => {
    if (mobileDrawer.classList.contains("open") && !e.target.closest("#mobileDrawer, #menu")) setDrawer(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && mobileDrawer.classList.contains("open")) { setDrawer(false); menuBtn.focus(); }
  });
}

// Log out from any public page (loads the auth module only when needed)
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-logout]");
  if (!btn) return;
  btn.disabled = true;
  try {
    const { signOutUser } = await import("./supabase.js");
    await signOutUser();
  } catch (err) {
    console.warn("Sign-out failed", err);
  }
  window.location.href = "index.html";
});

// 5. Interactive Sample Presentation Showcase Engine
window.sampleDecks = [
  {
    id: "science-solar",
    subject: "Science & Physics",
    subjectTheme: "science",
    topic: "Gravitation & Planetary Motion",
    grade: "Grade 9 • CBSE / ICSE",
    duration: "25 mins",
    slidesCount: 16,
    slides: {
      basic: {
        title: "Slide 1-4: Introduction to Gravity & Kepler's Laws",
        visual: "🌌 Animated elliptical orbits with sun at focal point",
        points: [
          "What is gravitation? Everyday gravitational forces vs celestial motion",
          "Kepler's Three Laws broken down with intuitive visual orbital diagrams",
          "Universal Law of Gravitation formula: F = G(m1·m2)/r² simplified"
        ],
        teacherNote: "Use the orbital comparison visual to test student intuition about planets farther away."
      },
      intermediate: {
        title: "Slide 5-11: Gravitational Potential & Free Fall Calculations",
        visual: "🛰️ Earth gravitational field lines and satellite velocity vector diagrams",
        points: [
          "Acceleration due to gravity (g) variation with altitude and depth",
          "Free fall physics: step-by-step motion equations with illustrated examples",
          "Orbital velocity & escape velocity illustrated for satellites"
        ],
        teacherNote: "Includes a 3-minute interactive check question slide for classroom discussion."
      },
      advanced: {
        title: "Slide 12-16: Real-World Applications & Black Holes",
        visual: "🪐 Tides diagram + Space-time curvature visual grid",
        points: [
          "How gravitational pull creates ocean tides (Lunar vs Solar alignment)",
          "Einstein's perspective: General Relativity & space-time curvature intro",
          "Quick recap quiz & homework inquiry prompt"
        ],
        teacherNote: "Engaging wrap-up visual comparing classical gravity with modern relativistic space-time."
      }
    }
  },
  {
    id: "bio-cells",
    subject: "Biology",
    subjectTheme: "biology",
    topic: "Cell Structure & Cell Division (Mitosis)",
    grade: "Grade 8-10 • All Boards",
    duration: "30 mins",
    slidesCount: 18,
    slides: {
      basic: {
        title: "Slide 1-5: Plant vs Animal Cells Structure",
        visual: "🔬 High-detail 3D labeled cell anatomy with color-coded organelles",
        points: [
          "Fundamental unit of life: Cell theory summary",
          "Interactive comparison table: Plant Cell vs Animal Cell",
          "Organelle spotlights: Nucleus, Mitochondria, Ribosomes, and Chloroplasts"
        ],
        teacherNote: "Organelle callouts appear sequentially so students can sketch them into their notebooks."
      },
      intermediate: {
        title: "Slide 6-12: The Cell Cycle & Mitosis Stages",
        visual: "🧬 Visual chromosome alignment and spindle fiber movement across PMAT",
        points: [
          "Interphase (G1, S, G2) growth and DNA replication",
          "Prophase, Metaphase, Anaphase, Telophase (PMAT) step-by-step breakdown",
          "Cytokinesis in animal vs plant cells (Cleavage furrow vs Cell plate)"
        ],
        teacherNote: "Each stage has a 'Spot the Difference' comparison slide."
      },
      advanced: {
        title: "Slide 13-18: Significance & Cell Cycle Regulation",
        visual: "📊 Cell division checkpoint schematic & cancer/uncontrolled growth context",
        points: [
          "Why Mitosis matters: Growth, tissue repair, and asexual reproduction",
          "Checkpoint regulation overview (G1/S checkpoint)",
          "Summary graphic organizer & 4-question formative assessment"
        ],
        teacherNote: "Includes print-friendly graphic organizer slide for teachers to distribute."
      }
    }
  },
  {
    id: "math-trig",
    subject: "Mathematics",
    subjectTheme: "math",
    topic: "Trigonometry & Heights and Distances",
    grade: "Grade 10 • CBSE / State",
    duration: "25 mins",
    slidesCount: 14,
    slides: {
      basic: {
        title: "Slide 1-4: The Right Triangle Ratios (SOH CAH TOA)",
        visual: "📐 Animated right-angled triangle with dynamic opposite/adjacent/hypotenuse labels",
        points: [
          "Understanding sine, cosine, tangent from right triangles",
          "Interactive unit angle table (0°, 30°, 45°, 60°, 90°) with memory trick",
          "Reciprocal ratios (cosec, sec, cot) explained simply"
        ],
        teacherNote: "Features a colorful mnemonics chart to help students recall values instantly."
      },
      intermediate: {
        title: "Slide 5-9: Angles of Elevation & Depression",
        visual: "🗼 Real-world illustrations: Lighthouse, tree height, and airplane elevation",
        points: [
          "Line of sight vs Horizontal level definitions",
          "Step-by-step blueprint for drawing geometry diagrams from word problems",
          "Worked examples: Finding the height of a building given shadow length"
        ],
        teacherNote: "Shows how to translate text problems into clean mathematical sketches."
      },
      advanced: {
        title: "Slide 10-14: Multi-Triangle Word Problems",
        visual: "🚢 Dual-angle ship observation problem with step-by-step equations",
        points: [
          "Problems with two observer positions and changing elevation angles",
          "Algebraic simplification tricks to avoid calculation mistakes",
          "Real-life STEM applications: GPS, architecture, and navigation"
        ],
        teacherNote: "Includes 2 challenge problems with full solution steps hidden until click."
      }
    }
  },
  {
    id: "history-indus",
    subject: "Social Science",
    subjectTheme: "history",
    topic: "The Indus Valley Civilization",
    grade: "Grade 6-9 • NCERT / ICSE",
    duration: "20 mins",
    slidesCount: 15,
    slides: {
      basic: {
        title: "Slide 1-5: Geography & Urban Planning",
        visual: "🏛️ 3D reconstruction of Mohenjo-Daro streets and the Great Bath",
        points: [
          "Geographical extent: Harappa, Mohenjo-daro, Lothal, Dholavira",
          "Town planning: Citadel vs Lower Town, baked brick architecture",
          "Advanced drainage systems and street grid layout"
        ],
        teacherNote: "High-contrast architectural diagrams comparing ancient grid layout with modern cities."
      },
      intermediate: {
        title: "Slide 6-10: Society, Trade & Daily Life",
        visual: "🏺 Harappan seals, terracotta toys, bronze Dancing Girl, and weights",
        points: [
          "Agriculture & food production: Granaries and canal evidence",
          "Trade networks with Mesopotamia and Persian Gulf (Lothal dockyard)",
          "Seals, pictographic script mysteries, and craftsmanship"
        ],
        teacherNote: "Interactive artifact observation slide asking students to deduce occupation from seals."
      },
      advanced: {
        title: "Slide 11-15: Theories of Decline & Legacy",
        visual: "🗺️ Paleoclimate maps showing drying river Saraswati / Ghaggar-Hakra",
        points: [
          "Decline theories: Climate change, river course shifting, ecological imbalance",
          "Enduring cultural legacies in modern South Asia",
          "Review timeline & classroom discussion questions"
        ],
        teacherNote: "Promotes critical thinking on why civilizations rise and decline."
      }
    }
  }
];

// Open Deck Preview Modal
window.openDeckModal = function(deckId) {
  const deck = window.sampleDecks.find(d => d.id === deckId);
  if (!deck) return;

  let modal = document.getElementById("deckModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "deckModal";
    modal.className = "modal-overlay";
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <div class="modal-content">
      <div class="modal-header">
        <div>
          <span class="eyebrow" style="margin:0;">SAMPLE PRESENTATION PREVIEW</span>
          <h3 style="margin-top: 4px;">${escapeHtml(deck.topic)}</h3>
        </div>
        <button class="modal-close" onclick="closeDeckModal()">&times;</button>
      </div>

      <div class="modal-body">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 20px;">
          <div style="display:flex; gap: 10px; align-items:center;">
            <span class="pill" style="background: var(--teal-light); color: var(--teal-dark); font-weight:700;">${escapeHtml(deck.subject)}</span>
            <span class="pill">${escapeHtml(deck.grade)}</span>
            <span class="pill">⏱️ ${escapeHtml(deck.duration)}</span>
            <span class="pill">📄 ${deck.slidesCount} Slides</span>
          </div>
          <a href="request.html" class="btn primary sm">Request Similar PPT</a>
        </div>

        <div class="slide-tabs">
          <button class="slide-tab-btn active" onclick="switchSlideTab('${deck.id}', 'basic', this)">🟢 1. Basic Level</button>
          <button class="slide-tab-btn" onclick="switchSlideTab('${deck.id}', 'intermediate', this)">🟡 2. Intermediate Level</button>
          <button class="slide-tab-btn" onclick="switchSlideTab('${deck.id}', 'advanced', this)">🟣 3. Advanced Level</button>
        </div>

        <div id="slideContent">
          ${renderSlideLevel(deck.slides.basic)}
        </div>
      </div>
    </div>
  `;

  modal.classList.add("active");
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeDeckModal();
  });
};

function renderSlideLevel(slideData) {
  return `
    <div class="slide-canvas">
      <div>
        <div style="display:flex; justify-content:space-between; color: rgba(255,255,255,0.7); font-size: 0.8rem; margin-bottom: 12px; text-transform:uppercase; letter-spacing:0.1em;">
          <span>Adhyayan Visual Learning</span>
          <span>Slide Preview</span>
        </div>
        <h4 style="color:#ffffff; font-size: 1.4rem; margin-bottom: 14px;">${escapeHtml(slideData.title)}</h4>
        <div style="background: rgba(255,255,255,0.1); border-radius: 12px; padding: 14px; margin-bottom: 16px; font-size: 0.95rem;">
          ${escapeHtml(slideData.visual)}
        </div>
        <ul style="color: #d1dce0; padding-left: 20px; font-size: 0.92rem; line-height: 1.7;">
          ${slideData.points.map(p => `<li>${escapeHtml(p)}</li>`).join("")}
        </ul>
      </div>
      <div style="margin-top: 20px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.15); font-size: 0.84rem; color: #a4b8bf;">
        <strong>👩‍🏫 Teacher Note:</strong> ${escapeHtml(slideData.teacherNote)}
      </div>
    </div>
  `;
}

window.switchSlideTab = function(deckId, level, btn) {
  const deck = window.sampleDecks.find(d => d.id === deckId);
  if (!deck) return;

  const tabs = document.querySelectorAll(".slide-tab-btn");
  tabs.forEach(t => t.classList.remove("active"));
  btn.classList.add("active");

  const container = document.getElementById("slideContent");
  if (container && deck.slides[level]) {
    container.innerHTML = renderSlideLevel(deck.slides[level]);
  }
};

window.closeDeckModal = function() {
  const modal = document.getElementById("deckModal");
  if (modal) modal.classList.remove("active");
};