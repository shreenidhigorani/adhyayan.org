/**
 * Supabase Web Client Configuration
 * Replace the project URL and anon public key with your values from Supabase Project Settings > API.
 * The anon key is a public browser key and is safe to be exposed in frontend JavaScript.
 */

export const supabaseConfig = {
  // Your Supabase Project URL (e.g. https://xyzcompany.supabase.co)
  supabaseUrl: "https://rznjhxldfrndxcbdluqw.supabase.co",

  // Your Supabase Public Anonymous API Key (starts with eyJhbGci...)
  supabaseAnonKey: "sb_publishable_Te8YwCwjv2LWJnE0FxDsQg_PYFarEWu",

  // Backend API URL (where Node.js Express server is hosted)
  backendApiUrl: "http://localhost:3000/api"
};
