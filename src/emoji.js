// Central registry for Telegram Premium custom emoji.
//
// Two sources are merged:
//   1. BUILTIN_EMOJI  - hard-coded entries ("fallback emoji": "custom_emoji_id").
//   2. premium_emojis - D1 table filled from the sudo panel ("💎 افزودن ایموجی پرمیوم").
// Entries from the panel override built-in ones. index.js refreshes the D1 copy
// (cached for CACHE_MS) before every webhook update, so every module's tg()
// helper picks the new emoji up automatically through applyCustomEmojiPayload().
const BUILTIN_EMOJI = Object.freeze({
  "♟": "5435966190436503384",
  "🎰": "5235989279024373566",
  "🎯": "6287439449664000621",
  "7⃣": "5825830190189649326",
});

const VS16 = "\uFE0F";
const CACHE_MS = 30000;
export const EMOJI_PANEL_CALLBACK = "sudo:emoji";
const EMOJI_PANEL_BUTTON = "💎 افزودن ایموجی پرمیوم";

let dynamicEmoji = {};
let loadedAt = 0;
let tableReady = false;
let patternCache = { key: "", pattern: null };

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Emoji may arrive with or without the variation selector; store them without it.
export function normalizeEmoji(value) {
  return String(value ?? "").replaceAll(VS16, "").trim();
}

function registry() {
  return { ...BUILTIN_EMOJI, ...dynamicEmoji };
}

function registryPattern(map) {
  const keys = Object.keys(map).sort((a, b) => b.length - a.length);
  if (!keys.length) return null;
  const key = keys.join("\u0000");
  if (patternCache.key !== key) {
    patternCache = {
      key,
      pattern: new RegExp("(" + keys.map((glyph) => [...glyph].map((char) => escapeRegExp(char) + VS16 + "?").join("")).join("|") + ")", "gu"),
    };
  }
  return patternCache.pattern;
}

export async function ensureEmojiTable(env) {
  if (tableReady) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS premium_emojis (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, fallback TEXT NOT NULL UNIQUE, " +
    "emoji_id TEXT NOT NULL, created_by TEXT, created_at INTEGER NOT NULL)"
  ).run();
  tableReady = true;
}

// Refresh the in-memory copy of the panel-registered emoji from D1.
export async function loadCustomEmoji(env, { force = false } = {}) {
  if (!env?.DB) return;
  if (!force && Date.now() - loadedAt < CACHE_MS) return;
  try {
    await ensureEmojiTable(env);
    const rows = await env.DB.prepare("SELECT fallback, emoji_id FROM premium_emojis").all();
    const next = {};
    for (const row of rows.results || []) {
      const fallback = normalizeEmoji(row.fallback);
      const emojiId = String(row.emoji_id || "").trim();
      if (fallback && emojiId) next[fallback] = emojiId;
    }
    dynamicEmoji = next;
    patternCache = { key: "", pattern: null };
    loadedAt = Date.now();
  } catch (error) {
    console.log("custom emoji load error", error?.message || String(error));
    loadedAt = Date.now() - CACHE_MS + 5000; // retry in ~5s
  }
}

export async function listCustomEmoji(env, limit = 30) {
  await ensureEmojiTable(env);
  const rows = await env.DB.prepare(
    "SELECT id, fallback, emoji_id FROM premium_emojis ORDER BY id DESC LIMIT ?"
  ).bind(limit).all();
  return rows.results || [];
}

export async function saveCustomEmoji(env, fallback, emojiId, userId) {
  await ensureEmojiTable(env);
  await env.DB.prepare(
    "INSERT INTO premium_emojis(fallback, emoji_id, created_by, created_at) VALUES(?,?,?,?) " +
    "ON CONFLICT(fallback) DO UPDATE SET emoji_id=excluded.emoji_id, created_by=excluded.created_by, created_at=excluded.created_at"
  ).bind(normalizeEmoji(fallback), String(emojiId), String(userId ?? ""), Math.floor(Date.now() / 1000)).run();
  await loadCustomEmoji(env, { force: true });
}

export async function deleteCustomEmoji(env, id) {
  await ensureEmojiTable(env);
  await env.DB.prepare("DELETE FROM premium_emojis WHERE id=?").bind(Number(id)).run();
  await loadCustomEmoji(env, { force: true });
}

export function customEmoji(fallback) {
  const value = String(fallback ?? "");
  const id = registry()[normalizeEmoji(value)];
  return id ? '<tg-emoji emoji-id="' + id + '">' + escapeHtml(value) + "</tg-emoji>" : escapeHtml(value);
}

// Replace registered glyphs with <tg-emoji> tags, leaving existing <tg-emoji> tags alone.
function replaceOutsideTags(html, pattern, map) {
  return html
    .split(/(<tg-emoji\b[^>]*>[\s\S]*?<\/tg-emoji>)/g)
    .map((part, index) => index % 2 ? part : part.replace(pattern, (match, glyph) =>
      '<tg-emoji emoji-id="' + map[normalizeEmoji(glyph)] + '">' + escapeHtml(glyph) + "</tg-emoji>"))
    .join("");
}

// Adds the "premium emoji" entry to the sudo main panel without touching index.js.
function injectSudoPanelButton(payload) {
  const rows = payload?.reply_markup?.inline_keyboard;
  if (!Array.isArray(rows)) return payload;
  const flat = rows.flat();
  if (!flat.some((button) => button?.callback_data === "sudo:stats")) return payload;
  if (flat.some((button) => button?.callback_data === EMOJI_PANEL_CALLBACK)) return payload;
  const next = [];
  for (const row of rows) {
    next.push(row);
    if (Array.isArray(row) && row.some((button) => button?.callback_data === "sudo:stats")) {
      next.push([{ text: EMOJI_PANEL_BUTTON, callback_data: EMOJI_PANEL_CALLBACK }]);
    }
  }
  return { ...payload, reply_markup: { ...payload.reply_markup, inline_keyboard: next } };
}

const COMMON_EMOJI = new Set(
  [..."😀 😃 😄 😁 😆 😅 😂 🙂 🙃 😉 😊 😍 🥰 😎 🤔 😴 😭 😢 😡 🤯 🥳 🤝 👋 🙏 👍 👎 👏 💪 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💯 🔥 ✨ ⭐ 🌟 ⚡ 💡 🎉 🎊 🏁 🚀 🎯 🎲 🎰 🏆 🥇 🥈 🥉 ⚽ 🏀 🎮 🎵 🎧 📌 📍 📎 📋 📊 📈 📉 📁 📂 📝 📢 📣 🔔 🔕 🔒 🔓 🔑 🔗 ⚙️ 🛠️ 🧩 💎 💰 💵 💳 🛒 🎁 🗑️ 🧹 🧰 🧪 🧬 🩺 🚫 ⛔ ⚠️ ❗ ❓ ✅ ☑️ ✔️ ❌ ✖️ ➕ ➖ ➡️ ⬅️ ⬆️ ⬇️ 🔄 🔃 🔁 🔂 ♻️ 🔍 🔎 🕒 ⏰ ⏳ ⌛ 📅 🗓️ 🌍 🌎 🌏 🌈 ☀️ 🌤️ ⛅ 🌧️ 🌦️ ⛈️ 🌩️ 🌨️ ❄️ 💧 ☔ 🌊 🌙 🌑 🌕 🌸 🌹 🌷 🍀 🌱 🌳 🍎 🍕 ☕ 🥤 🍔 🍟 🍰 🧁 🐱 🐶 🦊 🐼 🐸 🦋 🕊️ 🐦 🐧 🐢 🐍 🐉 🦄 👑 🎩 🧠 🫀 🫶 🫡 🫠 🫥 🫨 🫣 🫢 🫤 🩵 🩷 🩶 🩹 🫧 🪄 🪙 🪫 🪩 🪐 🛡️ 🗝️ 🧭 🪶 🪷 🪻 🪸 🪼 🪽 🪿 🫎 🫏 🫐 🫑 🫒 🫓 🫔 🫕 🫖 🫗 🫘 🫙 🫚 🫛".split(" "), ...["⚠","⭐","🗑","❤","☀","☔","⚙","➡","⬅","✔"]].flatMap(g => [g, g + VS16])
);

function colorizeInlineKeyboard(payload) {
  const rows = payload?.reply_markup?.inline_keyboard;
  if (!Array.isArray(rows)) return payload;
  const destructiveCallback = /(?:^|:)(?:delete|remove|cancel)(?::|$)/i;
  const destructiveLabel = /^(?:حذف|پاکسازی|لغو)(?:\\s|‌|$)|حذف لینک قوانین|قطع\\s*اتصال|خاموش‌کردن\\s*عضویت/u;
  const allButtons = rows.flat().filter(button => button && typeof button === "object");
  const hasGameButtons = allButtons.some(button =>
    /^p:game:/i.test(String(button.callback_data || "")) ||
    /^(?:🎡\\s*)?(?:Spin|Arena|Casino)$/i.test(String(button.text || "").trim())
  );
  const hasBackButton = allButtons.some(button => /بازگشت/u.test(String(button.text || "")) ||
    String(button.callback_data || "") === "p:home");
  const hasStatusButtons = allButtons.some(button =>
    /(?:فعال|روشن|غیرفعال|خاموش)(?:\\s|‌|$)/u.test(String(button.text || "")) ||
    /^p:toggle:/i.test(String(button.callback_data || ""))
  );
  return {
    ...payload,
    reply_markup: {
      ...payload.reply_markup,
      inline_keyboard: rows.map(row => row.map(button => {
        if (!button || typeof button !== "object" ||
            String(button.callback_data || "").startsWith("sudo:emoji:pick:")) return button;
        const callback = String(button.callback_data || "");
        const label = String(button.text || "");
        const withBackSign = /بازگشت/u.test(label) && !/^[‹<]/u.test(label.trim())
          ? { ...button, text: "‹ " + label } : button;
        // Semantic panel colors: close/details are neutral, navigation is purple,
        // enabled states are green, disabled states are red, games are purple.
        const withoutStyle = (value) => {
          const { style, ...rest } = value;
          return rest;
        };
        if (button.url) return button;
        if (callback === "p:close" || callback === "menu:close" ||
            /بستن(?:\\s|‌)*پنل/u.test(label) || /^بستن$/u.test(label)) {
          // Keep close and back visually opposite, with context-specific close colors.
          if (!hasGameButtons && hasBackButton && hasStatusButtons) {
            return { ...withoutStyle(withBackSign), style: "danger" };
          }
          return withoutStyle(withBackSign);
        }
        if (/بازگشت/u.test(label) || callback === "p:home") {
          return { ...withBackSign, style: "primary" };
        }
        // Folder/detail-entry buttons are neutral, not action/status buttons.
        if (callback.startsWith("p:folder:") ||
            /(?:^|:)(?:details?|settings|manage|open|info)(?:$|:)/i.test(callback)) {
          return withoutStyle(withBackSign);
        }
        const state = /(?:^|[:_])(on|enable|enabled|active)(?:$|[:_])/i.test(callback) ||
          /(?:فعال|روشن)(?:\s|‌|$)/u.test(label) ? "enabled" :
          /(?:^|[:_])(off|disable|disabled|inactive)(?:$|[:_])/i.test(callback) ||
          /(?:غیرفعال|خاموش)(?:\s|‌|$)/u.test(label) ? "disabled" : null;
        if (state === "enabled") return { ...withBackSign, style: "success" };
        if (state === "disabled") return { ...withBackSign, style: "danger" };
        if (/^p:game:/i.test(callback) || /^(?:🎡\s*)?(?:Spin|Arena)$/i.test(label)) {
          return { ...withBackSign, style: "primary" };
        }
        // Destructive actions stay red; ordinary detail/open buttons stay unstyled.
        if (destructiveCallback.test(callback) || destructiveLabel.test(label)) {
          return { ...withBackSign, style: "danger" };
        }
        if (button.style) return button;
        return withBackSign;
      }))
    }
  };
}
function cleanEmojiText(value, map = {}) {
  return String(value ?? "").replace(
    /(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)|(?:\p{Regional_Indicator}{2})|(?:[0-9#*]\uFE0F?\u20E3)/gu,
    glyph => COMMON_EMOJI.has(glyph) || map[normalizeEmoji(glyph)] ? glyph : ""
  );
}
function cleanInlineKeyboardLabels(payload) {
  const rows = payload?.reply_markup?.inline_keyboard;
  if (!Array.isArray(rows)) return payload;
  const clean = value => String(value ?? "")
    .replace(/(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)|(?:\p{Regional_Indicator}{2})|(?:[0-9#*]\uFE0F?\u20E3)/gu, "")
    .replace(/[\uFE0F\u200D\u20E3]/gu, "")
    .replace(/\s{2,}/g, " ").trim();
  return { ...payload, reply_markup: { ...payload.reply_markup,
    inline_keyboard: rows.map(row => row.map(button =>
      button && typeof button.text === "string" && !String(button.callback_data || "").startsWith("sudo:emoji:pick:")
        ? { ...button, text: clean(button.text) || "انتخاب" } : button
    ))
  }};
}
// Convert registered fallback glyphs in message text/captions to Telegram HTML.
// Inline-keyboard labels and sendDice emoji parameters are intentionally untouched.
export function applyCustomEmojiPayload(method, payload = {}) {
  if (!payload || typeof payload !== "object") return payload;
  payload = injectSudoPanelButton(payload);
  payload = colorizeInlineKeyboard(payload);
  payload = cleanInlineKeyboardLabels(payload);
  if (method === "answerCallbackQuery" && typeof payload.text === "string") {
    const text = payload.text.trim();
    if (text && !/^[✅⚠️🔒🎉⏳🔕🗑️🚫⚡🏁]/u.test(text)) {
      const prefix = /ادمین|سودو|دسترسی/u.test(text) ? "🔒 " :
        /ناموفق|خطا|نامعتبر|پیدا نشد|هنوز/u.test(text) ? "⚠️ " :
        /لغو|حذف/u.test(text) ? "🗑️ " :
        /ذخیره|ثبت|تأیید|تایید|موفق|انجام شد/u.test(text) ? "✅ " : "";
      if (prefix) payload = { ...payload, text: prefix + text };
    }
  }
  // Callback popups are plain Bot API text: never convert them to HTML/custom emoji.
  if (method === "answerCallbackQuery") return payload;
  if (payload.entities || payload.caption_entities) return payload;
  if (payload.parse_mode && payload.parse_mode !== "HTML") return payload;
  const map = registry();
  const pattern = registryPattern(map);
  if (!pattern) return payload;

  const fields = ["text", "caption"].filter((field) => typeof payload[field] === "string");
  const replaced = {};
  let changed = false;
  for (const field of fields) {
    const cleaned = cleanEmojiText(payload[field], map);
    const base = payload.parse_mode ? cleaned : escapeHtml(cleaned);
    const out = replaceOutsideTags(base, pattern, map);
    replaced[field] = out;
    if (out !== payload[field]) changed = true;
  }
  if (!changed) return payload;
  const next = { ...payload, ...replaced, parse_mode: "HTML" };
  return next;
}
