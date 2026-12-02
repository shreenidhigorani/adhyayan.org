/**
 * Public browser configuration.
 *
 * These two Supabase values are PUBLIC by design (the URL and the publishable/anon
 * key are meant to be shipped to browsers; Row Level Security protects the data).
 * NEVER put the service_role / secret key in this file.
 *
 * To change them without editing code, run:  npm run build:config
 * (reads SUPABASE_URL, SUPABASE_ANON_KEY, BACKEND_API_URL from the environment —
 *  see frontend/.env.example) which regenerates this file.
 */

const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);

export const supabaseConfig = {
  supabaseUrl: "https://rznjhxldfrndxcbdluqw.supabase.co",
  supabaseAnonKey: "sb_publishable_Te8YwCwjv2LWJnE0FxDsQg_PYFarEWu",

  // Backend (Node/Express) API base URL.
  //  - local development:  http://localhost:3000/api
  //  - production, frontend + API on the same host:  "/api"
  //  - production, API on a different host: set BACKEND_API_URL and run npm run build:config
  backendApiUrl: isLocal ? "http://localhost:3000/api" : "/api",
};
