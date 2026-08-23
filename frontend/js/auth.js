import { supabase, getUserProfile } from "./supabase.js";

const msg = document.getElementById("message");
const urlParams = new URLSearchParams(window.location.search);
const redirectUrl = urlParams.get("redirect");

// -------------------------------------------------------------
// 1. Teacher Registration
// -------------------------------------------------------------
document.getElementById("registerForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const registerBtn = document.getElementById("registerBtn");
  if (registerBtn) {
    registerBtn.disabled = true;
    registerBtn.textContent = "Creating Account…";
  }
  if (msg) msg.textContent = "Setting up your educator account…";

  try {
    const name = document.getElementById("name").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const whatsapp = document.getElementById("whatsapp").value.trim();

    // Sign up with Supabase Auth (metadata will trigger public.profiles creation)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          name,
          whatsapp,
          role: "teacher"
        }
      }
    });

    if (error) throw error;

    // Explicitly upsert profile record into public.profiles
    if (data.user) {
      await supabase.from("profiles").upsert({
        id: data.user.id,
        name,
        email,
        whatsapp,
        role: "teacher"
      });
    }

    if (window.showToast) {
      window.showToast("Account created successfully! Welcome to Adhyayan.", "success");
    }

    setTimeout(() => {
      location.href = redirectUrl || "dashboard.html";
    }, 1000);

  } catch (err) {
    console.error("Registration error:", err);
    if (registerBtn) {
      registerBtn.disabled = false;
      registerBtn.textContent = "Create Account & Get Started";
    }
    if (msg) msg.textContent = err.message;
    if (window.showToast) window.showToast(err.message, "error");
  }
});

// -------------------------------------------------------------
// 2. Teacher Login
// -------------------------------------------------------------
document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const loginBtn = document.getElementById("loginBtn");
  if (loginBtn) {
    loginBtn.disabled = true;
    loginBtn.textContent = "Signing in…";
  }
  if (msg) msg.textContent = "Authenticating…";

  try {
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    if (window.showToast) {
      window.showToast("Logged in successfully! Redirecting…", "success");
    }

    setTimeout(() => {
      location.href = redirectUrl || "dashboard.html";
    }, 1000);

  } catch (err) {
    console.error("Login error:", err);
    if (loginBtn) {
      loginBtn.disabled = false;
      loginBtn.textContent = "Sign In to Dashboard";
    }
    if (msg) msg.textContent = err.message;
    if (window.showToast) window.showToast(err.message, "error");
  }
});

// -------------------------------------------------------------
// 3. Admin & Volunteer Login
// -------------------------------------------------------------
document.getElementById("adminLoginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const adminBtn = document.getElementById("adminLoginBtn");
  if (adminBtn) {
    adminBtn.disabled = true;
    adminBtn.textContent = "Signing in…";
  }
  if (msg) msg.textContent = "Verifying volunteer credentials…";

  try {
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    // Check user profile for admin role
    const profile = await getUserProfile(data.user.uid || data.user.id);

    if (!profile || profile.role !== "admin") {
      await supabase.auth.signOut();
      if (adminBtn) {
        adminBtn.disabled = false;
        adminBtn.textContent = "Sign In to Volunteer Dashboard";
      }
      const errorMsg = "Access restricted: This account does not have volunteer admin permissions.";
      if (msg) msg.textContent = errorMsg;
      if (window.showToast) window.showToast(errorMsg, "error");
      return;
    }

    if (window.showToast) {
      window.showToast("Volunteer login successful!", "success");
    }

    setTimeout(() => {
      location.href = "admin-dashboard.html";
    }, 1000);

  } catch (err) {
    console.error("Admin login error:", err);
    if (adminBtn) {
      adminBtn.disabled = false;
      adminBtn.textContent = "Sign In to Volunteer Dashboard";
    }
    if (msg) msg.textContent = err.message;
    if (window.showToast) window.showToast(err.message, "error");
  }
});

// -------------------------------------------------------------
// 4. Password Reset Email
// -------------------------------------------------------------

document.getElementById("resetRequestForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const resetBtn = document.getElementById("resetRequestBtn");
  const email = document.getElementById("resetEmail").value.trim();

  const role =
    new URLSearchParams(window.location.search).get("role") || "teacher";

  if (resetBtn) {
    resetBtn.disabled = true;
    resetBtn.textContent = "Sending…";
  }

  if (msg) {
    msg.textContent = "Sending password reset email…";
  }

  try {
    const resetRedirectUrl =
      `${window.location.origin}/frontend/reset-password.html?role=${role}`;

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: resetRedirectUrl
    });

    if (error) throw error;

    if (msg) {
      msg.textContent =
        "Password reset email sent. Please check your inbox.";
    }

    if (window.showToast) {
      window.showToast(
        "Password reset email sent. Check your inbox.",
        "success"
      );
    }

    if (resetBtn) {
      resetBtn.textContent = "Email Sent ✓";
    }

  } catch (err) {
    console.error("Password reset error:", err);

    if (resetBtn) {
      resetBtn.disabled = false;
      resetBtn.textContent = "Send Reset Link";
    }

    if (msg) {
      msg.textContent = err.message;
    }

    if (window.showToast) {
      window.showToast(err.message, "error");
    }
  }
});

// -------------------------------------------------------------
// 5. Update Password
// -------------------------------------------------------------

document.getElementById("resetPasswordForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();

  const updateBtn = document.getElementById("updatePasswordBtn");
  const newPassword = document.getElementById("newPassword").value;
  const confirmPassword = document.getElementById("confirmPassword").value;

  if (newPassword !== confirmPassword) {
    if (msg) msg.textContent = "Passwords do not match.";
    if (window.showToast) {
      window.showToast("Passwords do not match.", "error");
    }
    return;
  }

  if (newPassword.length < 6) {
    if (msg) {
      msg.textContent = "Password must be at least 6 characters long.";
    }

    if (window.showToast) {
      window.showToast(
        "Password must be at least 6 characters long.",
        "error"
      );
    }
    return;
  }

  if (updateBtn) {
    updateBtn.disabled = true;
    updateBtn.textContent = "Updating…";
  }

  if (msg) msg.textContent = "Checking recovery session…";

  try {
    // Make sure the recovery session exists
    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError) throw sessionError;

    if (!sessionData.session) {
      throw new Error(
        "Password recovery session is missing or has expired. Please request a new reset link."
      );
    }

    if (msg) msg.textContent = "Updating your password…";

    const { error } = await supabase.auth.updateUser({
      password: newPassword
    });

    if (error) throw error;

    if (msg) {
      msg.textContent =
        "Password updated successfully! You can now log in.";
    }

    if (window.showToast) {
      window.showToast(
        "Password updated successfully!",
        "success"
      );
    }

    if (updateBtn) {
      updateBtn.textContent = "Password Updated ✓";
    }

    // Sign out of the recovery session before returning to login
    await supabase.auth.signOut();

    const role =
  new URLSearchParams(window.location.search).get("role") || "teacher";

  setTimeout(() => {
    window.location.href =
    role === "admin" ? "admin-login.html" : "login.html";
  }, 1500);

  } catch (err) {
    console.error("Password update error:", err);

    if (updateBtn) {
      updateBtn.disabled = false;
      updateBtn.textContent = "Update Password";
    }

    if (msg) msg.textContent = err.message;

    if (window.showToast) {
      window.showToast(err.message, "error");
    }
  }
});


// -------------------------------------------------------------
// 6. Handle Supabase Password Recovery Session
// -------------------------------------------------------------

if (document.getElementById("resetPasswordForm")) {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      console.log("Password recovery session detected.");

      if (!session) {
        if (msg) {
          msg.textContent =
            "Password recovery session is invalid or expired.";
        }
      }
    }
  });
}