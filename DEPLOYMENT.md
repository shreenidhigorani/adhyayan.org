# Adhyayan — Deployment & Operations Guide

## 0. Before anything: is your Supabase project alive?

Free-tier projects are paused after about a week of inactivity and can't be restored after a long
pause window. Yours reportedly sat idle for ~2 months. **Nothing in the code can tell whether it is paused** —
check it yourself, in this order. Do **not** create a new project and do **not** run destructive SQL.

1. Supabase Dashboard → your project (`rznjhxldfrndxcbdluqw`). A "Project paused" banner means it is paused.
2. If paused → **Restore project**, wait until status is *Healthy*. If no restore button exists (too long paused),
   use *Download backups* if offered, and only then consider a new project (re-run `schema.sql`, re-point config).
3. **Table Editor**: `profiles`, `requests`, `contact_inquiries` exist and your old rows are there.
4. **Authentication → Users**: your old users are listed.
5. **Storage**: bucket `presentations` exists; old files still listed.
6. Run `supabase/schema.sql` (section 1). Safe to re-run; deletes nothing.
7. **Authentication → URL Configuration** (section 2).
8. Do a real registration + login on the live site (section 7).

## 1. Database, RLS and Storage

Dashboard → **SQL Editor → New query** → paste all of `supabase/schema.sql` → **Run**.
* Idempotent: creates only what's missing, re-creates policies by name, never drops tables or rows.
* Secure role handling: new users are always `teacher`; roles can't be changed from the website.
* Makes bucket `presentations` **private** (existing files untouched). Old public links stored in
  `deliverable_url` keep working because the website converts them to signed links on demand.
* Allowed uploads: `.ppt`, `.pptx`, `.pdf` (≤ 50 MB). `.zip` is no longer accepted.
* Enables realtime on `requests` so dashboards update live.

**First admin:** register normally on `register.html`, then run `supabase/make-first-admin.sql`
(after editing the e-mail) in the SQL editor. Repeat for each volunteer.

## 2. Supabase Auth settings

Authentication → **URL Configuration**
* **Site URL:** `https://adhyayan.org`
* **Redirect URLs** (add all you use):
  `https://adhyayan.org/reset-password.html`, `https://adhyayan.org/login.html`,
  `http://localhost:3000/reset-password.html`, `http://localhost:3000/login.html`

Authentication → **Providers → Email**: decide whether *Confirm email* is on. If on, new teachers must click
the link Supabase e-mails them before logging in (the site tells them so). Supabase's built-in mailer is heavily
rate-limited — for production set **Authentication → SMTP Settings** to your own SMTP.
Optionally raise the minimum password length there (the site already requires 8+ with a letter and a number).

## 3. Environment variables

**Backend** (`backend/.env`, never committed — see `backend/.env.example`):

| Variable | Needed | Notes |
|---|---|---|
| `SUPABASE_URL` | yes | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Settings → API. **Server only.** The API refuses to start without it |
| `FRONTEND_URL` | yes (prod) | site origin(s), comma-separated; used for CORS and e-mail links |
| `NODE_ENV` | prod | `production` |
| `SMTP_HOST/PORT/USER/PASS/SECURE` | for e-mail | without them **no e-mail is sent** (reported honestly) |
| `SMTP_FROM` | for e-mail | e.g. `Adhyayan <notifications@adhyayan.org>` |
| `ADMIN_NOTIFICATION_EMAIL` | for e-mail | inbox for new-request alerts + contact messages |
| `EMAIL_LOGO_URL` | optional | absolute https URL of your logo |
| `SERVE_FRONTEND`, `TRUST_PROXY`, `PORT` | optional | see `.env.example` |

**Frontend**: only public values (Supabase URL + anon/publishable key) live in `frontend/js/supabase-config.js`
(already set to your project). To change them per environment: `SUPABASE_URL=… SUPABASE_ANON_KEY=… BACKEND_API_URL=… npm run build:config`.

## 4. Deploy

Firebase Hosting/Functions are gone, so choose a new host. Two simple shapes:

**A. One service (simplest):** any Node host (Render, Railway, Fly.io, a VPS…). Build `npm run install:backend`,
start `npm start`, set the env vars above plus `SERVE_FRONTEND=true`. Website and `/api` share one origin, so no CORS setup.

**B. Split:** frontend on any static host (Netlify, Cloudflare Pages, GitHub Pages, Vercel…; publish the `frontend/` folder),
API on a Node host. Then: set `BACKEND_API_URL=https://api.example.org/api` and run `npm run build:config`
before publishing the frontend, and set the API's `FRONTEND_URL=https://adhyayan.org` (CORS allows only that origin).

**Custom domain:** point `adhyayan.org` DNS at your host per its docs, enable HTTPS, then make sure Site URL /
Redirect URLs (section 2), `FRONTEND_URL` and the `sitemap.xml`/`robots.txt`/canonical URLs (already `https://adhyayan.org`) match.

## 5. Commands

```bash
npm run install:backend
cp backend/.env.example backend/.env      # fill in
npm start                                  # http://localhost:3000 (site + API in development)
npm test --prefix backend                  # local tests (fake Supabase)
curl http://localhost:3000/api/health      # shows supabase/smtp configured flags
```

## 6. Logo

Logo files live in `frontend/assets/` (see `frontend/assets/README.txt`). Overwrite them to change the logo.

## 7. Post-deploy verification (these need your real Supabase/SMTP — they have NOT been run for you)

1. `GET /api/health` → `"ok": true`, `"database": "ok"`, and `smtpConfigured` matching your setup.
2. Register a teacher → profile row appears in `profiles` with role `teacher`.
3. Log in/out; open `dashboard.html` logged-out → redirected to login.
4. Submit a request → row in `requests` (status `open`), confirmation + admin e-mails arrive.
5. Promote an admin (section 1) → admin login → queue shows the request; change status, assign a volunteer.
6. Upload a `.pptx` → status `ready`, teacher e-mailed; teacher's dashboard "Download" opens it; a *different* teacher
   cannot open it (try the URL).
7. Try as a teacher in the browser console to update `role` or a request's `status` → must be rejected.
8. Forgot-password e-mail → link opens `reset-password.html` → password changes; an expired link shows a clear message.
9. Contact form → row in `contact_inquiries` + e-mail to `ADMIN_NOTIFICATION_EMAIL`.
