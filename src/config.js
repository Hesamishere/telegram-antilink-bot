// Shared parsing helpers. Invalid or missing JSON returns the caller-provided fallback.
export function safeJson(value, fallback = null) {
  if (typeof value !== "string") return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

// Superuser identities are deployment-specific and must never be hard-coded.
export function isSuperuser(userId, env) {
  if (userId == null) return false;
  const configured = String(env?.SUPERUSER_IDS || "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean);
  return configured.includes(String(userId));
}
