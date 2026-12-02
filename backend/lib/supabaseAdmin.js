/**
 * Privileged Supabase client (service_role). SERVER-SIDE ONLY.
 * Returns null when credentials are missing/invalid so callers can answer 503
 * instead of silently pretending to work.
 */
const { createClient } = require("@supabase/supabase-js");
const config = require("../config");

let client = null;

if (config.problems().filter((p) => p.startsWith("SUPABASE")).length === 0) {
  client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

module.exports = client;
