/**
 * Authentication pages: register, login, admin login, forgot password, reset password.
 * All behaviour lives here once; pages only include this module.
 */

import { supabase, getUserProfile, safeRedirect, signOutUser } from "./supabase.js";
import { EMAIL_RE, passwordProblem, friendlyError } from "./utils.js";

const msg = document.getElementById("message");
msg?.setAttribute("role", "status");
msg?.setAttribute("aria-live", "polite");

const params = new URLSearchParams(window.location.search);
const redirectTo = params.get("redirect");

function say(text, type) {
  if (msg) {
    msg.textContent = text || "";
    msg.dataset.type = type || "";
  }
  if (text && type && window.showToast) window.showToast(text, type);
}

function busy(btn, label) {
  if (!btn) return () => {};
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = label;
  return () => { btn.disabled = false; btn.textContent = original; };
}

function authMessage(err) {
  const m = String(err?.message || "");
  if (/invalid login credentials/i.test(m)) return "Incorrect email or password.";
  if (/email not confirmed/i.test(m)) return "Please confirm your email address first — check your inbox for the confirmation link.";
  if (/already registered|already been registered|user_already_exists/i.test(m) || err?.code === "user_already_exists") {
    return "An account with this email already exists. Try logging in instead.";
  }
  if (/rate limit|too many/i.test(m) || err?.status === 429) return "Too many attempts. Please wait a few minutes and try again.";
  if (/password.*(short|weak|least)/i.test(m)) return "Please choose a stronger password.";
  return friendlyError(err);
}

// -----------------------------------------------------------------------------
// 1. Registration (always creates a teacher; the role is never sent from the browser)
// -----------------------------------------------------------------------------
document.getElementById("registerForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("name").value.trim();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const confirm = document.getElementById("confirmPassword")?.value ?? password;
  const whatsapp = document.getElementById("whatsapp").value.trim();

  if (name.length < 2 || name.length > 100) return say("Please enter your full name (2–100 characters).", "error");
  if (!EMAIL_RE.test(email)) return say("Please enter a valid email address.", "error");
  const pwProblem = passwordProblem(password);
  if (pwProblem) return say(pwProblem, "error");
  if (password !== confirm) return say("Passwords do not match.", "error");
  if (whatsapp && !/^[+0-9 ()-]{7,20}$/.test(whatsapp)) return say("Please enter a valid WhatsApp number or leave it empty.", "error");

  const done = busy(document.getElementById("registerBtn"), "Creating Account…");
  say("Setting up your educator account…");

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name, whatsapp },
        emailRedirectTo: new URL("login.html", window.location.href).href,
      },
    });
    if (error) throw error;

    // With e-mail confirmation on, an already-registered address returns a user with no identities.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      done();
      return say("An account with this email already exists. Try logging in instead.", "error");
    }

    if (data.session) {
      say("Account created! Welcome to Adhyayan.", "success");
      setTimeout(() => window.location.assign(safeRedirect(redirectTo, "dashboard.html")), 900);
    } else {
      // Email confirmation is enabled in Supabase: the user must confirm before logging in.
      say("Account created! Please check your email and click the confirmation link, then log in.", "success");
      document.getElementById("registerBtn").textContent = "Check your email ✓";
    }
  } catch (err) {
    console.error("Registration error:", err);
    done();
    say(authMessage(err), "error");
  }
});

// -----------------------------------------------------------------------------
// 2. Teacher login
// -----------------------------------------------------------------------------
document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  if (!EMAIL_RE.test(email)) return say("Please enter a valid email address.", "error");
  if (!password) return say("Please enter your password.", "error");

  const done = busy(document.getElementById("loginBtn"), "Signing in…");
  say("Authenticating…");

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;

    const profile = await getUserProfile(data.user.id);
    const fallback = profile?.role === "admin" ? "admin-dashboard.html" : "dashboard.html";
    say("Logged in successfully! Redirecting…", "success");
    setTimeout(() => window.location.assign(safeRedirect(redirectTo, fallback)), 600);
  } catch (err) {
    console.error("Login error:", err);
    done();
    say(authMessage(err), "error");
  }
});

// -----------------------------------------------------------------------------
// 3. Admin / volunteer login (role is verified from the database, not from the form)
// -----------------------------------------------------------------------------
document.getElementById("adminLoginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  if (!EMAIL_RE.test(email)) return say("Please enter a valid email address.", "error");
  if (!password) return say("Please enter your password.", "error");

  const done = busy(document.getElementById("adminLoginBtn"), "Signing in…");
  say("Verifying volunteer credentials…");

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;

    const profile = await getUserProfile(data.user.id);
    if (!profile || profile.role !== "admin") {
      await signOutUser();
      done();
      return say("Access restricted: this account does not have volunteer admin permissions.", "error");
    }
    say("Volunteer login successful!", "success");
    setTimeout(() => window.location.assign("admin-dashboard.html"), 600);
  } catch (err) {
    console.error("Admin login error:", err);
    done();
    say(authMessage(err), "error");
  }
});

// -----------------------------------------------------------------------------
// 4. Forgot password: send recovery e-mail
// -----------------------------------------------------------------------------
document.getElementById("resetRequestForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("resetEmail").value.trim();
  if (!EMAIL_RE.test(email)) return say("Please enter a valid email address.", "error");

  const role = params.get("role") === "admin" ? "admin" : "teacher";
  const done = busy(document.getElementById("resetRequestBtn"), "Sending…");
  say("Sending password reset email…");

  try {
    // This exact URL must be listed under Supabase > Authentication > URL Configuration > Redirect URLs.
    const redirect = new URL(`reset-password.html?role=${role}`, window.location.href).href;
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect });
    if (error) throw error;

    say("If an account exists for this address, a reset link is on its way. Please check your inbox (and spam folder).", "success");
    document.getElementById("resetRequestBtn").textContent = "Email Sent ✓";
  } catch (err) {
    console.error("Password reset error:", err);
    done();
    say(authMessage(err), "error");
  }
});

// -----------------------------------------------------------------------------
// 5. Reset password (arrives from the recovery e-mail link)
// -----------------------------------------------------------------------------
const resetForm = document.getElementById("resetPasswordForm");

if (resetForm) {
  const updateBtn = document.getElementById("updatePasswordBtn");
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const linkError = hash.get("error_description") || params.get("error_description");
  const looksLikeRecovery = hash.get("type") === "recovery" || params.has("code");
  let recoveryReady = false;

  const expired = (text) => {
    updateBtn.disabled = true;
    msg.innerHTML = "";
    msg.append(`${text} `);
    const a = document.createElement("a");
    a.href = `forgot-password.html?role=${params.get("role") === "admin" ? "admin" : "teacher"}`;
    a.textContent = "Request a new reset link";
    msg.append(a);
    msg.dataset.type = "error";
  };

  if (linkError || hash.get("error")) {
    expired("This password reset link is invalid or has expired.");
  } else {
    updateBtn.disabled = true;
    say("Verifying your reset link…");

    const markReady = () => {
      recoveryReady = true;
      updateBtn.disabled = false;
      say("");
    };

    supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setTimeout(markReady, 0);
    });

    // getSession() waits until the URL token has been processed.
    supabase.auth.getSession().then(({ data }) => {
      if (data.session && (looksLikeRecovery || recoveryReady)) markReady();
      else if (!recoveryReady) setTimeout(() => {
        if (!recoveryReady) expired("This password reset link is invalid or has expired.");
      }, 2500);
    });
  }

  resetForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!recoveryReady) return;
    const newPassword = document.getElementById("newPassword").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    const problem = passwordProblem(newPassword);
    if (problem) return say(problem, "error");
    if (newPassword !== confirmPassword) return say("Passwords do not match.", "error");

    const done = busy(updateBtn, "Updating…");
    try {
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) throw new Error("Your reset link has expired. Please request a new one.");

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      say("Password updated successfully! Redirecting to login…", "success");
      updateBtn.textContent = "Password Updated ✓";
      await signOutUser();
      const role = params.get("role") === "admin" ? "admin-login.html" : "login.html";
      setTimeout(() => window.location.assign(role), 1500);
    } catch (err) {
      console.error("Password update error:", err);
      done();
      if (/expired|session/i.test(err.message)) expired("Your reset link has expired.");
      else say(/same password/i.test(err.message) ? "Please choose a password different from your old one." : authMessage(err), "error");
    }
  });
}
