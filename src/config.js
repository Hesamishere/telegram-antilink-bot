// Shared parsing helpers. Invalid or missing JSON returns the caller-provided fallback.
export function safeJson(value, fallback = null) {
  if (typeof value !== "string") return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

// Superuser access is opt-in and configured per deployment.
// An unset/empty SUPERUSER_IDS intentionally grants no global sudo access.
export function isSuperuser(userId, env) {
  if (userId == null) return false;
  const ids = String(env?.SUPERUSER_IDS || "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean);
  return ids.includes(String(userId));
}
