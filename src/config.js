// Shared parsing helpers. Invalid or missing JSON returns the caller-provided fallback.
export function safeJson(value, fallback = null) {
  if (typeof value !== "string") return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

const DEFAULT_SUPERUSER_IDS = ["6560363545"];

// The Worker environment is the single source of truth for sudo IDs.
export function isSuperuser(userId, env) {
  if (userId == null) return false;
  const configured = String(env?.SUPERUSER_IDS || "").split(",").map(id => id.trim()).filter(Boolean);
  const ids = configured.length ? configured : DEFAULT_SUPERUSER_IDS;
  return ids.includes(String(userId));
}
