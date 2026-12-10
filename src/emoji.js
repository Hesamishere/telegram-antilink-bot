// Central registry for Telegram Premium custom emoji.
// Add new entries as: "fallback emoji": "Telegram custom_emoji_id".
const CUSTOM_EMOJI = Object.freeze({
  "♟": "5435966190436503384",
});

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function customEmoji(fallback) {
  const value = String(fallback ?? "");
  const id = CUSTOM_EMOJI[value];
  return id ? '<tg-emoji emoji-id="' + id + '">' + escapeHtml(value) + "</tg-emoji>" : escapeHtml(value);
}

// Convert registered fallback glyphs in message text/captions to Telegram HTML.
// Inline-keyboard labels and sendDice emoji parameters are intentionally untouched.
export function applyCustomEmojiPayload(method, payload = {}) {
  if (!payload || typeof payload !== "object") return payload;
  if (payload.entities || payload.caption_entities) return payload;
  const next = { ...payload };
  let changed = false;
  for (const field of ["text", "caption"]) {
    if (typeof next[field] !== "string") continue;
    let value = next[field];
    for (const [fallback, id] of Object.entries(CUSTOM_EMOJI)) {
      if (!value.includes(fallback)) continue;
      if (!next.parse_mode) value = escapeHtml(value);
      value = value.split(fallback).join('<tg-emoji emoji-id="' + id + '">' + escapeHtml(fallback) + "</tg-emoji>");
      changed = true;
    }
    next[field] = value;
  }
  if (!changed) return payload;
  if (next.parse_mode && next.parse_mode !== "HTML") return payload;
  next.parse_mode = "HTML";
  return next;
}
