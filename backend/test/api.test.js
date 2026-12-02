/**
 * Local API tests (node --test). They run the REAL Express routes against an
 * in-memory FAKE Supabase, so they verify validation, authorization, upload
 * safety and error handling. They do NOT prove that your live Supabase project,
 * RLS policies, Storage or SMTP work — test those with the checklist in DEPLOYMENT.md.
 */
process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "https://test-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
process.env.FRONTEND_URL = "https://adhyayan.org";
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "ADMIN_NOTIFICATION_EMAIL"]) delete process.env[k];

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");

// ---------------------------------------------------------------- fake Supabase
const TEACHER = { id: crypto.randomUUID(), email: "teacher@school.org" };
const ADMIN = { id: crypto.randomUUID(), email: "admin@adhyayan.org" };
const db = {
  profiles: [{ id: TEACHER.id, role: "teacher" }, { id: ADMIN.id, role: "admin" }],
  requests: [],
  contact_inquiries: [],
};
const storage = { uploads: [], removed: [] };
const fail = { next: null }; // e.g. { table: "requests", op: "update" }

class Query {
  constructor(name) { this.name = name; this.filters = []; this.op = "select"; this.returning = false; }
  select() { if (this.op !== "select") this.returning = true; return this; }
  insert(rows) { this.op = "insert"; this.payload = rows; return this; }
  update(u) { this.op = "update"; this.payload = u; return this; }
  delete() { this.op = "delete"; return this; }
  eq(k, v) { this.filters.push((r) => r[k] === v); return this; }
  gte(k, v) { this.filters.push((r) => r[k] >= v); return this; }
  limit() { return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }
  then(res, rej) { return Promise.resolve(this.exec()).then(res, rej); }
  exec() {
    if (fail.next && fail.next.table === this.name && fail.next.op === this.op) {
      fail.next = null;
      return { data: null, error: { message: "injected failure" } };
    }
    const rows = db[this.name];
    const match = (r) => this.filters.every((f) => f(r));
    let out;
    if (this.op === "insert") {
      out = this.payload.map((r) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...r }));
      rows.push(...out);
    } else if (this.op === "update") {
      out = rows.filter(match);
      out.forEach((r) => Object.assign(r, this.payload));
    } else if (this.op === "delete") {
      out = rows.filter(match);
      db[this.name] = rows.filter((r) => !match(r));
    } else out = rows.filter(match);
    if (!this.returning && this.op !== "select") return { data: null, error: null };
    if (this.mode === "single") return out.length ? { data: out[0], error: null } : { data: null, error: { code: "PGRST116", message: "no rows" } };
    if (this.mode === "maybe") return { data: out[0] || null, error: null };
    return { data: out, error: null };
  }
}

const fakeSupabase = {
  auth: {
    async getUser(token) {
      if (token === "teacher-token") return { data: { user: TEACHER }, error: null };
      if (token === "admin-token") return { data: { user: ADMIN }, error: null };
      if (token === "outage-token") return { data: null, error: { name: "AuthRetryableFetchError", message: "fetch failed" } };
      return { data: null, error: { status: 401, message: "invalid JWT" } };
    },
  },
  from: (name) => new Query(name),
  storage: {
    from: () => ({
      async upload(p, buf, opts) { storage.uploads.push({ path: p, size: buf.length, opts }); return { error: null }; },
      async remove(paths) { storage.removed.push(...paths); return { error: null }; },
    }),
  },
};

require.cache[require.resolve("../lib/supabaseAdmin")] = { id: "x", filename: "x", loaded: true, exports: fakeSupabase };
const app = require("../server");
const { _internal } = require("../services/emailService");

let server, base;
test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
test.after(() => server.close());

const call = (p, { method = "GET", token, json, form, headers = {} } = {}) =>
  fetch(base + p, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(json ? { "Content-Type": "application/json" } : {}), ...headers },
    body: json ? JSON.stringify(json) : form,
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null), headers: r.headers }));

const tomorrow = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
const goodRequest = () => ({
  teacherName: "Priya Sharma", className: "Grade 9", board: "CBSE", subject: "Physics",
  topic: "Gravitation and planetary motion", language: "English", neededBy: tomorrow,
  duration: "20–30 minutes", delivery: "Email", notes: "Focus on Kepler's laws",
});

// ---------------------------------------------------------------- health
test("health reports configuration without secrets", async () => {
  const r = await call("/health");
  assert.equal(r.status, 200);
  assert.equal(r.body.database, "ok");
  assert.equal(r.body.smtpConfigured, false);
  assert.ok(!JSON.stringify(r.body).includes("test-service-role-key"));
});

// ---------------------------------------------------------------- auth
test("protected routes reject missing / invalid tokens", async () => {
  assert.equal((await call("/requests", { method: "POST", json: goodRequest() })).status, 401);
  assert.equal((await call("/requests", { method: "POST", json: goodRequest(), token: "bad" })).status, 401);
  assert.equal((await call("/requests/x/status", { method: "PATCH", json: {} })).status, 401);
});

test("auth-service outage is a 503, not a 401", async () => {
  const r = await call("/requests", { method: "POST", json: goodRequest(), token: "outage-token" });
  assert.equal(r.status, 503);
});

test("teachers cannot use admin endpoints", async () => {
  const id = crypto.randomUUID();
  assert.equal((await call(`/requests/${id}/status`, { method: "PATCH", token: "teacher-token", json: { status: "ready" } })).status, 403);
  assert.equal((await call(`/requests/${id}`, { method: "DELETE", token: "teacher-token" })).status, 403);
  const form = new FormData();
  form.append("file", new Blob(["%PDF-1.4"]), "a.pdf");
  assert.equal((await call(`/requests/${id}/upload`, { method: "POST", token: "teacher-token", form })).status, 403);
});

// ---------------------------------------------------------------- create request
test("request validation", async () => {
  const bad = (patch) => call("/requests", { method: "POST", token: "teacher-token", json: { ...goodRequest(), ...patch } });
  assert.equal((await bad({ topic: "" })).status, 400);
  assert.equal((await bad({ neededBy: "tomorrow" })).status, 400);
  assert.equal((await bad({ neededBy: "2020-01-01" })).status, 400);
  assert.equal((await bad({ notes: "x".repeat(2001) })).status, 400);
  assert.equal(db.requests.length, 0);
});

test("request creation uses the verified identity, ignores spoofed fields, reports e-mail honestly", async () => {
  const r = await call("/requests", {
    method: "POST", token: "teacher-token",
    json: { ...goodRequest(), userId: "attacker", teacherEmail: "evil@x.org", status: "completed", deliverableUrl: "https://evil" },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.emails.confirmation.sent, false);          // SMTP not configured -> honest
  assert.match(r.body.emails.confirmation.reason, /SMTP/);
  const row = db.requests[0];
  assert.equal(row.user_id, TEACHER.id);
  assert.equal(row.teacher_email, TEACHER.email);
  assert.equal(row.status, "open");
  assert.equal(row.deliverable_url, undefined);
});

test("duplicate submission within two minutes is rejected", async () => {
  const r = await call("/requests", { method: "POST", token: "teacher-token", json: goodRequest() });
  assert.equal(r.status, 409);
  assert.equal(db.requests.length, 1);
});

test("database failure is an error, never a fake success", async () => {
  fail.next = { table: "requests", op: "insert" };
  const r = await call("/requests", { method: "POST", token: "teacher-token", json: { ...goodRequest(), topic: "A different topic" } });
  assert.equal(r.status, 500);
  assert.equal(r.body.ok, false);
  assert.ok(!/injected/.test(JSON.stringify(r.body)), "internal error text must not leak");
});

// ---------------------------------------------------------------- admin status
test("admin status updates are validated", async () => {
  const id = db.requests[0].id;
  const patch = (json) => call(`/requests/${id}/status`, { method: "PATCH", token: "admin-token", json });
  assert.equal((await patch({ status: "hacked" })).status, 400);
  assert.equal((await patch({ status: "ready" })).status, 400, "ready needs a deliverable");
  assert.equal((await patch({ deliverableUrl: "javascript:alert(1)" })).status, 400);
  assert.equal((await patch({})).status, 400);
  assert.equal((await call(`/requests/not-a-uuid/status`, { method: "PATCH", token: "admin-token", json: { status: "open" } })).status, 400);
  assert.equal((await call(`/requests/${crypto.randomUUID()}/status`, { method: "PATCH", token: "admin-token", json: { status: "open" } })).status, 404);

  let r = await patch({ status: "in-progress", assignedTo: "Aryan", adminNotes: "On it", notifyTeacher: true });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, "in-progress");
  assert.equal(r.body.data.assigned_to, "Aryan");
  assert.equal(r.body.email.sent, false);

  r = await patch({ deliverableUrl: "https://drive.google.com/file/d/abc/view", status: "ready" });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, "ready");
});

// ---------------------------------------------------------------- upload
const uploadForm = (name, content, type = "application/pdf") => {
  const f = new FormData();
  f.append("file", new Blob([content], { type }), name);
  return f;
};

test("upload rejects unsafe or invalid files", async () => {
  const id = db.requests[0].id;
  const up = (form) => call(`/requests/${id}/upload`, { method: "POST", token: "admin-token", form });
  assert.equal((await up(uploadForm("virus.exe", "MZ", "application/octet-stream"))).status, 400);
  assert.equal((await up(uploadForm("notes.pdf", "this is not a pdf"))).status, 400, "magic bytes must match");
  assert.equal((await up(uploadForm("deck.pptx", "%PDF-1.4 disguised", "application/vnd.openxmlformats-officedocument.presentationml.presentation"))).status, 400);
  assert.equal((await up(uploadForm("deck.pdf", "%PDF-1.4", "text/html"))).status, 400, "client MIME type must be allowed");
  assert.equal((await call(`/requests/${id}/upload`, { method: "POST", token: "admin-token" })).status, 400, "no file");
  assert.equal((await call(`/requests/${crypto.randomUUID()}/upload`, { method: "POST", token: "admin-token", form: uploadForm("a.pdf", "%PDF-1.4 ok") })).status, 404);
  assert.equal(storage.uploads.length, 0, "nothing may reach storage for rejected files");
});

test("upload enforces the 50 MB limit", async () => {
  const id = db.requests[0].id;
  const big = Buffer.alloc(51 * 1024 * 1024, 0x41);
  big.write("%PDF-1.4");
  const r = await call(`/requests/${id}/upload`, { method: "POST", token: "admin-token", form: uploadForm("big.pdf", big) });
  assert.equal(r.status, 413);
});

test("valid upload: safe path, private storage reference, status ready, honest e-mail result", async () => {
  const id = db.requests[0].id;
  const r = await call(`/requests/${id}/upload`, {
    method: "POST", token: "admin-token",
    form: uploadForm("../../etc/pass wd & évil.pdf", "%PDF-1.7 hello"),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "ready");
  const u = storage.uploads.at(-1);
  assert.match(u.path, new RegExp(`^${id}/\\d+_[A-Za-z0-9_-]+\\.pdf$`));
  assert.ok(!u.path.includes(".."));
  assert.equal(u.opts.contentType, "application/pdf");
  assert.equal(u.opts.upsert, false);
  assert.equal(db.requests[0].deliverable_url, `storage://presentations/${u.path}`);
  assert.equal(r.body.email.sent, false);
});

test("a database failure after upload removes the orphaned file and reports an error", async () => {
  const id = db.requests[0].id;
  fail.next = { table: "requests", op: "update" };
  const r = await call(`/requests/${id}/upload`, { method: "POST", token: "admin-token", form: uploadForm("deck.ppt", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]), "application/vnd.ms-powerpoint") });
  assert.equal(r.status, 500);
  assert.equal(storage.removed.length, 1);
});

// ---------------------------------------------------------------- delete
test("admin can delete a request; second delete is 404", async () => {
  const id = db.requests[0].id;
  assert.equal((await call(`/requests/${id}`, { method: "DELETE", token: "admin-token" })).status, 200);
  assert.equal((await call(`/requests/${id}`, { method: "DELETE", token: "admin-token" })).status, 404);
});

// ---------------------------------------------------------------- contact / transport
test("contact form validates, stores, and never claims an e-mail was sent when SMTP is missing", async () => {
  assert.equal((await call("/contact", { method: "POST", json: { name: "A", email: "x", message: "hi" } })).status, 400);
  assert.equal((await call("/contact", { method: "POST", json: { name: "Asha", email: "asha@school.org", message: "" } })).status, 400);
  const r = await call("/contact", { method: "POST", json: { name: "Asha", email: "asha@school.org", message: "Hello team, great work!" } });
  assert.equal(r.status, 200);
  assert.equal(r.body.email.sent, false);
  assert.equal(db.contact_inquiries.length, 1);
  assert.equal(db.contact_inquiries[0].subject, "General Inquiry");
});

test("CORS only allows the configured frontend origin", async () => {
  const evil = await call("/health", { headers: { Origin: "https://evil.example" } });
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
  const good = await call("/health", { headers: { Origin: "https://adhyayan.org" } });
  assert.equal(good.headers.get("access-control-allow-origin"), "https://adhyayan.org");
});

test("malformed JSON, oversized bodies and unknown routes", async () => {
  const bad = await fetch(base + "/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" });
  assert.equal(bad.status, 400);
  const huge = await fetch(base + "/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "x".repeat(200000) }) });
  assert.equal(huge.status, 413);
  assert.equal((await call("/nope")).status, 404);
});

test("e-mail templates escape HTML and strip header injection", () => {
  assert.equal(_internal.esc(`<script>alert("x")</script>`), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  assert.equal(_internal.header("Hi\r\nBcc: evil@x.org"), "Hi Bcc: evil@x.org");
});

test("contact endpoint is rate limited", async () => {
  let limited = false;
  for (let i = 0; i < 12 && !limited; i++) {
    const r = await call("/contact", { method: "POST", json: { name: "Spam Bot", email: "bot@x.org", message: "spam spam spam" } });
    if (r.status === 429) limited = true;
  }
  assert.ok(limited, "expected HTTP 429 after repeated submissions");
});
