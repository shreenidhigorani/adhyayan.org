/**
 * Supabase Client Initialization & Authentication Helpers
 */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { supabaseConfig } from "./supabase-config.js";

// Initialize Supabase Client
export const supabase = createClient(
  supabaseConfig.supabaseUrl,
  supabaseConfig.supabaseAnonKey
);

export const BACKEND_URL = supabaseConfig.backendApiUrl;

/**
 * Get current authenticated user
 */
export async function getCurrentUser() {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

/**
 * Get user profile data from public.profiles
 */
export async function getUserProfile(userId) {
  if (!userId) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();

  if (error) {
    console.warn("Profile fetch error:", error);
    return null;
  }
  return data;
}

/**
 * Auth state change listener wrapper
 */
export function onAuthStateChanged(callback) {
  // Check initial session
  supabase.auth.getSession().then(({ data: { session } }) => {
    callback(session?.user || null);
  });

  // Subscribe to auth events
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user || null);
  });

  return subscription;
}
