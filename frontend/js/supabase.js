/**
 * Supabase client + shared authentication helpers.
 * Every page imports auth behaviour from here (no per-page duplicates).
 */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.112.3/+esm";
import { supabaseConfig } from "./supabase-config.js";

export const BACKEND_URL = supabaseConfig.backendApiUrl;

export const isSupabaseConfigured = Boolean(
  supabaseConfig.supabaseUrl &&
  supabaseConfig.supabaseAnonKey &&
  !/YOUR-PROJECT|your-project/i.test(supabaseConfig.supabaseUrl)
);

export const supabase = createClient(supabaseConfig.supabaseUrl, supabaseConfig.supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Only same-site .html pages are valid post-login redirects (prevents open redirects). */
export function safeRedirect(value, fallback) {
  if (!value) return fallback;
  try {
    const url = new URL(value, window.location.href);
    if (url.origin !== window.location.origin) return fallback;
    const file = url.pathname.split("/").pop();
    if (!/^[a-z0-9-]+\.html$/i.test(file)) return fallback;
    return file + url.search;
  } catch {
    return fallback;
  }
}

/** Current user (null when logged out or the stored session is no longer valid). */
export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) return null;
  return data.session.user;
}

/**
 * Profile of the signed-in user. If the row is missing (account created before the
 * database trigger existed) the repair function creates it — always as 'teacher'.
 * Returns { profile, error }. `error` is set when the database could not be reached.
 */
export async function getUserProfile(userId) {
  if (!userId) return null;
  const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) {
    console.warn("Profile fetch error:", error.message);
    return null;
  }
  if (data) return data;

  const { data: created, error: rpcError } = await supabase.rpc("ensure_my_profile");
  if (rpcError) {
    console.warn("Profile repair failed:", rpcError.message);
    return null;
  }
  return created || null;
}

/**
 * Calls back with the user once, then only when the signed-in user actually changes
 * (login, logout, sign-out in another tab). Token refreshes do not re-trigger it, so
 * pages never double-load or double-subscribe.
 */
export function onAuthStateChanged(callback) {
  let lastId;
  let started = false;
  const emit = (user) => {
    const id = user ? user.id : null;
    if (started && id === lastId) return;
    started = true;
    lastId = id;
    callback(user || null);
  };

  supabase.auth.getSession().then(({ data }) => emit(data.session?.user || null));

  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION" || event === "USER_UPDATED") return;
    // Defer: calling Supabase inside this callback synchronously can deadlock.
    setTimeout(() => emit(session?.user || null), 0);
  });
  return subscription;
}

/** Sign out and clear per-user local data. */
export async function signOutUser() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("adhyayan_request_draft"))
      .forEach((k) => localStorage.removeItem(k));
  } catch { /* storage unavailable */ }
  const { error } = await supabase.auth.signOut();
  if (error) console.warn("Sign-out error:", error.message);
}

/**
 * Page guard. Resolves with { user, profile } or redirects and resolves with null.
 *   role: "teacher" -> teachers only (admins are sent to the admin dashboard)
 *   role: "admin"   -> admins only
 *   role: "any"     -> any signed-in user
 * NOTE: this is user-experience only. Real enforcement is Row Level Security and
 * the backend's server-side admin check.
 */
export async function requireUser({ role = "any", loginPage = "login.html" } = {}) {
  const user = await getCurrentUser();
  if (!user) {
    const here = window.location.pathname.split("/").pop() + window.location.search;
    window.location.replace(`${loginPage}?redirect=${encodeURIComponent(here)}`);
    return null;
  }
  const profile = await getUserProfile(user.id);
  if (!profile) {
    window.showToast?.("We could not load your account. Please try again in a moment.", "error");
    return { user, profile: null };
  }
  if (role === "admin" && profile.role !== "admin") {
    window.showToast?.("Access denied: admin permission required.", "error");
    await signOutUser();
    setTimeout(() => window.location.replace("admin-login.html"), 800);
    return null;
  }
  if (role === "teacher" && profile.role === "admin") {
    window.location.replace("admin-dashboard.html");
    return null;
  }
  return { user, profile };
}

/**
 * fetch() wrapper for the backend API: attaches the access token, retries once with a
 * refreshed token on 401, and turns network failures into readable errors.
 * Resolves { ok, status, data }. Throws ApiNetworkError if the server is unreachable.
 */
export class ApiNetworkError extends Error {}

export async function apiFetch(path, { method = "GET", json, formData } = {}) {
  const send = async (token) => {
    const headers = { Authorization: `Bearer ${token}` };
    let body;
    if (json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    } else if (formData) {
      body = formData;
    }
    let res;
    try {
      res = await fetch(`${BACKEND_URL}${path}`, { method, headers, body });
    } catch {
      throw new ApiNetworkError("Could not reach the Adhyayan server. Please check your connection and try again.");
    }
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON error body */ }
    return { ok: res.ok, status: res.status, data };
  };

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    window.location.replace("login.html");
    throw new Error("Please log in again.");
  }

  let result = await send(session.access_token);
  if (result.status === 401) {
    const { data: refreshed, error } = await supabase.auth.refreshSession();
    if (error || !refreshed.session) {
      await signOutUser();
      window.showToast?.("Your session expired. Please log in again.", "warning");
      setTimeout(() => window.location.replace("login.html"), 800);
      throw new Error("Your session expired. Please log in again.");
    }
    result = await send(refreshed.session.access_token);
  }
  return result;
}

/** Extracts a readable message from an API error response. */
export function apiErrorMessage(result, fallback = "Something went wrong. Please try again.") {
  return (result && result.data && result.data.error) || fallback;
}
