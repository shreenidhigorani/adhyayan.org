# Adhyayan — free visual presentations for teachers

Teachers request an educational presentation on a topic; a student volunteer team builds it and
delivers it. **Supabase is the only backend platform** (Auth + Postgres + Storage). There is no Firebase.

```
adhyayan/
├── frontend/            Static website (HTML/CSS/ES modules) — host anywhere
│   ├── assets/          favicon.svg + put your logo.png here (see "Add your logo")
│   ├── css/style.css
│   └── js/              app.js (nav/footer/toasts), supabase.js (client + auth helpers + apiFetch),
│                        auth.js, request.js, dashboard.js, request-details.js, profile.js,
│                        admin.js, admin-request.js, deliverables.js, utils.js, supabase-config.js
├── backend/             Node/Express API (needs SUPABASE_SERVICE_ROLE_KEY + SMTP)
│   ├── routes/api.js    requests, upload, status, delete, contact, health
│   ├── services/emailService.js
│   └── test/            local API tests (fake Supabase)
├── supabase/
│   ├── schema.sql              safe-to-re-run schema + RLS + Storage policies
│   └── make-first-admin.sql    create your first admin (run manually)
├── scripts/generate-frontend-config.js
└── DEPLOYMENT.md        full deploy + Supabase recovery checklist
```

## Run locally

```bash
npm run install:backend                 # installs backend dependencies
cp backend/.env.example backend/.env    # then fill in the values (see DEPLOYMENT.md)
npm start                               # API + website on http://localhost:3000
npm test --prefix backend               # local API tests (do not touch real Supabase)
```

The website works without SMTP, but **no e-mails are sent** until SMTP is configured; the API
says so honestly instead of claiming success.

## Add your logo

1. Save your logo as **`frontend/assets/logo.png`** (square, transparent background, ≥ 256×256 px).
2. Refresh. It replaces the green "A" tile in the header, footer and volunteer portal. If the
   file is missing, the "A" tile is shown, so nothing breaks.
3. Optional: set `EMAIL_LOGO_URL=https://adhyayan.org/assets/logo.png` in `backend/.env` to show it
   in e-mails. The pages already use `/assets/logo.png` as the social-sharing image.
4. Using an SVG or a wide wordmark? See `frontend/assets/README.txt`.

## Security model (short)

* New accounts are always `teacher`. Roles can only be changed from the Supabase SQL editor
  (`supabase/make-first-admin.sql`); a database trigger and column privileges block self-promotion.
* Row Level Security on every table; teachers see only their own requests; only admins update,
  assign, upload, delete. The backend re-checks admin rights on every privileged call.
* Storage bucket `presentations` is **private**; teachers get short-lived signed links for their own files only.
* The `service_role` key lives only in `backend/.env`. The browser only has the public anon key.

Everything else (Supabase dashboard steps, redirect URLs, SMTP, hosting, custom domain, CORS,
verification checklist) is in **DEPLOYMENT.md**.
