// Shared parsing helpers. Invalid or missing JSON returns the caller-provided fallback.
export function safeJson(value, fallback = null) {
  if (typeof value !== "string") return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

// Global Sudo access is deployment-specific. An unset or empty SUPERUSER_IDS grants no access.
export function isSuperuser(userId, env) {
  if (userId == null) return false;
  const ids = String(env?.SUPERUSER_IDS ?? "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean);
  return ids.includes(String(userId));
}
