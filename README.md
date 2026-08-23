# Adhyayan — Full-Stack Educational NGO Platform

Service-based NGO platform empowering educators with custom, curriculum-aligned visual presentations (PPTs).

---

## 🏗️ Project Structure

```text
adhyayan/
├── backend/                  # Node.js & Express Backend API
│   ├── routes/
│   │   └── api.js            # Presentation requests, file upload, status & email endpoints
│   ├── services/
│   │   └── emailService.js   # Automated HTML email engine (Nodemailer)
│   ├── .env.example          # Environment variables template
│   ├── package.json          # Express, Multer, Nodemailer, @supabase/supabase-js
│   └── server.js             # API server entry point
├── supabase/
│   └── schema.sql            # PostgreSQL schema, RLS policies, triggers, & Storage bucket
├── frontend/                 # Static & Dynamic Modern Front-End
│   ├── index.html            # Landing page with interactive sample slide deck modal
│   ├── about.html            # About student volunteer team & mission
│   ├── how-it-works.html     # 4-step educator guide
│   ├── educators.html        # Presentation standards & curriculum guide
│   ├── faq.html              # Frequently Asked Questions
│   ├── contact.html          # Contact form connected to email API
│   ├── register.html         # Teacher account registration
│   ├── login.html            # Teacher account login
│   ├── dashboard.html        # Teacher real-time request tracker & PPT downloads
│   ├── request.html          # 4-step interactive presentation request wizard
│   ├── request-details.html  # Teacher request status & download viewer
│   ├── profile.html          # Educator profile management
│   ├── admin-login.html      # Student volunteer login
│   ├── admin-dashboard.html  # Volunteer pipeline queue & CSV export
│   ├── admin-request.html    # Drag-and-drop PPT file uploader & dispatch tools
│   ├── css/
│   │   └── style.css         # Complete design system, glassmorphism & responsive UI
│   └── js/
│       ├── app.js            # Navigation, mobile drawer, toast engine, slide modal
│       ├── supabase-config.js# Supabase URL & Anon Key config
│       ├── supabase.js       # Supabase client & auth helpers
│       ├── auth.js           # Supabase Auth logic
│       ├── request.js        # 4-step wizard & submission logic
│       ├── dashboard.js      # Teacher request tracking with Supabase real-time
│       ├── request-details.js# Individual request status stepper & deliverable viewer
│       ├── admin.js          # Volunteer pipeline with live search & CSV export
│       ├── admin-request.js  # PPT file uploader to Supabase Storage & email dispatcher
│       └── profile.js        # Profile management
└── README.md
```

---

## ⚡ Quick Start Guide

### 1. Supabase Setup (Database & Storage)

1. Create a free project at [supabase.com](https://supabase.com).
2. In your Supabase Dashboard, go to **SQL Editor**.
3. Copy the entire contents of [`supabase/schema.sql`](file:///C:/Users/manit/.gemini/antigravity/scratch/adhyayan.org-main/supabase/schema.sql) and click **Run**.
   * This automatically creates:
     * `public.profiles` table with automatic user creation trigger.
     * `public.requests` table with strict Row Level Security (RLS).
     * `public.contact_inquiries` table.
     * `presentations` Supabase Storage bucket with public download policies.
4. Go to **Project Settings > API** and copy:
   * **Project URL**
   * **`anon` `public` key**
   * **`service_role` `secret` key**

---

### 2. Frontend Configuration

Open [`frontend/js/supabase-config.js`](file:///C:/Users/manit/.gemini/antigravity/scratch/adhyayan.org-main/frontend/js/supabase-config.js) and paste your credentials:

```javascript
export const supabaseConfig = {
  supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
  supabaseAnonKey: "YOUR-ANON-PUBLIC-KEY",
  backendApiUrl: "http://localhost:3000/api"
};
```

---

### 3. Backend Setup & Automated Email Service

1. Navigate to the `backend` directory:
   ```bash
   cd backend
   npm install
   ```

2. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```

3. Fill in your credentials in `backend/.env`:
   ```env
   PORT=3000
   SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=YOUR-SERVICE-ROLE-KEY
   
   # SMTP Email Credentials (Gmail, Resend, Brevo, SendGrid, etc.)
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your-app-password
   SMTP_FROM="Adhyayan <notifications@adhyayan.org>"
   ADMIN_NOTIFICATION_EMAIL=team@adhyayan.org
   ```

4. Start the backend server:
   ```bash
   npm start
   # Or for hot-reloading: npm run dev
   ```

---

### 4. Create an Admin Account

1. Register an account on the website at `register.html`.
2. In your Supabase Dashboard > **Table Editor** > `profiles`:
   * Change that user's `role` from `'teacher'` to `'admin'`.
3. Now you can log in through `admin-login.html` to access the volunteer queue, upload slide decks, and manage requests!

---

## 📧 Automated Email Notifications

The backend includes built-in transactional HTML email dispatches:
1. **Request Received Confirmation**: Sent to the teacher immediately upon submitting a request.
2. **New Request Queue Alert**: Sent to the volunteer collective (`team@adhyayan.org`).
3. **Presentation Ready & Download Link**: Sent to the teacher when a volunteer uploads a `.pptx` or attaches a deliverable link in the admin portal.
4. **Status Update Alerts**: Sent when a request transitions pipeline stages.
5. **Contact Inquiries**: Forwarded to the volunteer team.

---

## 📊 Presentation Upload Workflow

1. A student volunteer claims a request in `admin-dashboard.html`.
2. In `admin-request.html`, the volunteer drags and drops the finished PowerPoint presentation (`.pptx`, `.ppt`, `.pdf`, `.zip`).
3. Clicking **"Upload to Storage & Notify Teacher"**:
   * Saves the file to the `presentations` bucket in Supabase Storage.
   * Generates a public deliverable download URL.
   * Updates the request status to **Ready**.
   * Automatically sends the "Your Presentation is Ready" email with the download link directly to the teacher.
