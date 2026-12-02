/**
 * Deliverable (presentation file) links.
 *
 * deliverable_url may hold:
 *   storage://presentations/<request-id>/<file>       -> private file (current format)
 *   https://<project>.supabase.co/storage/v1/object/public|sign/presentations/<path>
 *                                                       -> legacy link to the same bucket
 *   any other https:// link (e.g. Google Drive)        -> external, opened as-is
 * Private files are opened through short-lived signed URLs created with the
 * user's own session, so Storage RLS decides who may download.
 */

import { supabase } from "./supabase.js";

const BUCKET = "presentations";

export function storagePathOf(value) {
  const v = String(value || "");
  if (v.startsWith(`storage://${BUCKET}/`)) return decodeURIComponent(v.slice(`storage://${BUCKET}/`.length));
  const m = v.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/presentations\/([^?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export const isExternalLink = (value) => /^https?:\/\//i.test(String(value || "")) && !storagePathOf(value);

/** Resolves to { url } or { error }. */
export async function resolveDeliverable(value, { download = true } = {}) {
  const path = storagePathOf(value);
  if (!path) {
    return /^https?:\/\//i.test(String(value || "")) ? { url: value } : { error: "No download available yet." };
  }
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 10, download ? { download: true } : undefined);
  if (error || !data?.signedUrl) {
    const missing = /not found|does not exist/i.test(error?.message || "");
    return { error: missing ? "This file could not be found. Please contact the Adhyayan team." : "Could not create a download link. Please try again." };
  }
  return { url: data.signedUrl };
}

/** Click handler: opens/downloads a deliverable and reports failures to the user. */
export async function openDeliverable(value, button) {
  const original = button?.innerHTML;
  if (button) { button.disabled = true; button.textContent = "Preparing…"; }
  try {
    const result = await resolveDeliverable(value);
    if (result.error) {
      window.showToast?.(result.error, "error");
      return;
    }
    if (isExternalLink(value)) window.open(result.url, "_blank", "noopener,noreferrer");
    else window.location.assign(result.url);
  } finally {
    if (button) { button.disabled = false; button.innerHTML = original; }
  }
}

/** Wires any [data-download] button inside `root`. */
export function bindDownloadButtons(root, lookup) {
  root.querySelectorAll("[data-download]").forEach((btn) => {
    btn.addEventListener("click", () => openDeliverable(lookup(btn.dataset.download), btn));
  });
}
