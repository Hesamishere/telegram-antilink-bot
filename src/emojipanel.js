// Sudo panel: "💎 افزودن ایموجی پرمیوم".
// Flow (private chat with the sudo user only):
//   1) bot asks for a random normal emoji          -> state await_fallback
//   2) bot asks for the premium (custom) emoji      -> state await_custom
//   3) the pair is stored in D1 (premium_emojis) and, from then on, every
//      occurrence of the normal emoji in bot messages is sent as the premium one.
//   4) the panel offers "register another" so the cycle can repeat.
import {
  applyCustomEmojiPayload, deleteCustomEmoji, ensureEmojiTable, listCustomEmoji,
  loadCustomEmoji, normalizeEmoji, saveCustomEmoji,
} from "./emoji.js";

const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;
const EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)/u;
const SEGMENTER = typeof Intl !== "undefined" && Intl.Segmenter
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

async function tg(env, method, payload = {}) {
  payload = applyCustomEmojiPayload(method, payload);
  const res = await fetch(API(env.BOT_TOKEN, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || `Telegram API error: ${method}`);
  return data.result;
}

function esc(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function ensureStateTable(env) {
  await ensureEmojiTable(env);
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS emoji_panel_state (user_id TEXT PRIMARY KEY, step TEXT NOT NULL, fallback TEXT, updated_at INTEGER NOT NULL)"
  ).run();
}

async function getState(env, userId) {
  await ensureStateTable(env);
  return env.DB.prepare("SELECT step, fallback FROM emoji_panel_state WHERE user_id=?").bind(String(userId)).first();
}

async function setState(env, userId, step, fallback = null) {
  await ensureStateTable(env);
  await env.DB.prepare(
    "INSERT INTO emoji_panel_state(user_id, step, fallback, updated_at) VALUES(?,?,?,?) " +
    "ON CONFLICT(user_id) DO UPDATE SET step=excluded.step, fallback=excluded.fallback, updated_at=excluded.updated_at"
  ).bind(String(userId), step, fallback, Math.floor(Date.now() / 1000)).run();
}

async function clearState(env, userId) {
  await ensureStateTable(env);
  await env.DB.prepare("DELETE FROM emoji_panel_state WHERE user_id=?").bind(String(userId)).run();
}

// Returns the emoji if the text is exactly one ordinary emoji, otherwise null.
function singleEmoji(text) {
  const value = String(text || "").trim();
  if (!value) return null;
  const parts = SEGMENTER ? [...SEGMENTER.segment(value)].map((s) => s.segment) : [...value];
  if (parts.length !== 1) return null;
  return EMOJI_RE.test(parts[0]) ? parts[0] : null;
}

function customEmojiEntity(msg) {
  return [...(msg.entities || []), ...(msg.caption_entities || [])].find((e) => e.type === "custom_emoji");
}

const BACK_ROW = [{ text: "⬅️ بازگشت به پنل", callback_data: "menu:admin" }];
const CANCEL_KEYBOARD = { inline_keyboard: [[{ text: "❌ لغو", callback_data: "sudo:emoji:cancel" }]] };

function startText() {
  return "💎 <b>افزودن ایموجی پرمیوم</b>\n\n" +
    "مرحله ۱ از ۲: یک <b>ایموجی معمولی (رندوم)</b> بفرست؛ همونی که می‌خوای در پیام‌های ربات با نسخه پرمیومش جایگزین بشه.\n\n" +
    "فقط یک ایموجی بفرست. برای لغو /cancel بزن.";
}

async function showStart(env, chatId, messageId) {
  const payload = { chat_id: chatId, text: startText(), parse_mode: "HTML", reply_markup: CANCEL_KEYBOARD };
  if (messageId) {
    try { return await tg(env, "editMessageText", { ...payload, message_id: messageId }); } catch { /* fall back to a new message */ }
  }
  return tg(env, "sendMessage", payload);
}

async function listText(env) {
  const rows = await listCustomEmoji(env, 30);
  if (!rows.length) return { text: "📋 <b>ایموجی‌های پرمیوم ثبت‌شده</b>\n\nهنوز چیزی ثبت نشده.", rows };
  const lines = rows.map((row, index) => `${index + 1}. ${esc(row.fallback)} ← <code>${esc(row.emoji_id)}</code>`);
  return { text: "📋 <b>ایموجی‌های پرمیوم ثبت‌شده</b>\n\n" + lines.join("\n") + "\n\nبرای حذف، روی دکمه‌ی مربوطه بزن.", rows };
}

async function showList(env, chatId, messageId) {
  const { text, rows } = await listText(env);
  const keyboard = rows.map((row) => [{ text: "🗑 حذف " + row.fallback, callback_data: "sudo:emoji:del:" + row.id }]);
  keyboard.push([{ text: "➕ ثبت ایموجی جدید", callback_data: "sudo:emoji" }], BACK_ROW);
  const payload = { chat_id: chatId, text, parse_mode: "HTML", reply_markup: { inline_keyboard: keyboard } };
  try { return await tg(env, "editMessageText", { ...payload, message_id: messageId }); }
  catch { return tg(env, "sendMessage", payload); }
}

// Handles callback_data starting with "sudo:emoji". Returns true when handled.
export async function handleEmojiPanelCallback(env, q, isSudo) {
  const data = String(q?.data || "");
  if (!data.startsWith("sudo:emoji")) return false;
  const chatId = q.message?.chat?.id;
  const messageId = q.message?.message_id;
  if (!isSudo) {
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "دسترسی فقط برای Sudo است.", show_alert: true });
    return true;
  }
  if (!chatId || q.message?.chat?.type !== "private") {
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "این پنل فقط در پیوی ربات کار می‌کند.", show_alert: true });
    return true;
  }
  await tg(env, "answerCallbackQuery", { callback_query_id: q.id });
  await loadCustomEmoji(env, { force: true });

  if (data === "sudo:emoji") {
    await setState(env, q.from.id, "await_fallback");
    await showStart(env, chatId, messageId);
  } else if (data === "sudo:emoji:cancel") {
    await clearState(env, q.from.id);
    await tg(env, "editMessageText", {
      chat_id: chatId, message_id: messageId, text: "❌ ثبت ایموجی لغو شد.", parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "➕ ثبت ایموجی", callback_data: "sudo:emoji" }], BACK_ROW] },
    });
  } else if (data === "sudo:emoji:list") {
    await showList(env, chatId, messageId);
  } else if (data.startsWith("sudo:emoji:del:")) {
    await deleteCustomEmoji(env, data.slice("sudo:emoji:del:".length));
    await showList(env, chatId, messageId);
  }
  return true;
}

// Handles private messages while the sudo user is inside the panel flow. Returns true when handled.
export async function handleEmojiPanelMessage(env, msg, isSudo) {
  if (!isSudo || msg?.chat?.type !== "private" || !msg.from) return false;
  const state = await getState(env, msg.from.id);
  if (!state) return false;
  const chatId = msg.chat.id;
  const text = String(msg.text || "").trim();
  const reply = (body, extra = {}) => tg(env, "sendMessage", {
    chat_id: chatId, text: body, parse_mode: "HTML",
    reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true }, ...extra,
  });

  if (/^\/cancel(?:@\w+)?$/i.test(text) || text === "لغو") {
    await clearState(env, msg.from.id);
    await reply("❌ ثبت ایموجی لغو شد.", {
      reply_markup: { inline_keyboard: [[{ text: "➕ ثبت ایموجی", callback_data: "sudo:emoji" }], BACK_ROW] },
    });
    return true;
  }
  // Any other command leaves the flow and is processed normally (e.g. /start).
  if (text.startsWith("/")) { await clearState(env, msg.from.id); return false; }

  if (state.step === "await_fallback") {
    if (customEmojiEntity(msg)) {
      await reply("این ایموجی پرمیومه. اول باید یک ایموجی <b>معمولی</b> بفرستی؛ نسخه‌ی پرمیوم رو تو مرحله‌ی بعد می‌گیرم.", { reply_markup: CANCEL_KEYBOARD });
      return true;
    }
    const emoji = singleEmoji(msg.text);
    if (!emoji) {
      await reply("فقط <b>یک</b> ایموجی معمولی بفرست (بدون متن اضافه).", { reply_markup: CANCEL_KEYBOARD });
      return true;
    }
    await setState(env, msg.from.id, "await_custom", normalizeEmoji(emoji));
    await reply(
      "✅ ایموجی معمولی: " + esc(emoji) + "\n\n" +
      "مرحله ۲ از ۲: حالا <b>ایموجی پرمیوم (کاستوم)</b> رو بفرست؛ همونی که از این به بعد در پیام‌های ربات نمایش داده می‌شه.",
      { reply_markup: CANCEL_KEYBOARD },
    );
    return true;
  }

  if (state.step === "await_custom") {
    const entity = customEmojiEntity(msg);
    if (!entity?.custom_emoji_id) {
      await reply("ایموجی پرمیوم پیدا نشد. یک <b>ایموجی کاستوم (پرمیوم)</b> بفرست.", { reply_markup: CANCEL_KEYBOARD });
      return true;
    }
    const emojiId = String(entity.custom_emoji_id);
    try {
      const stickers = await tg(env, "getCustomEmojiStickers", { custom_emoji_ids: [emojiId] });
      if (Array.isArray(stickers) && !stickers.length) {
        await reply("این ایموجی پرمیوم معتبر نیست. یکی دیگه بفرست.", { reply_markup: CANCEL_KEYBOARD });
        return true;
      }
    } catch (error) {
      console.log("custom emoji validation skipped", error?.message || String(error));
    }
    const fallback = state.fallback;
    await saveCustomEmoji(env, fallback, emojiId, msg.from.id);
    await clearState(env, msg.from.id);
    await reply(
      "✅ <b>ایموجی پرمیوم ثبت شد.</b>\n\n" +
      "ایموجی معمولی: " + esc(fallback) + "\n" +
      "شناسه: <code>" + esc(emojiId) + "</code>\n\n" +
      "از این به بعد " + esc(fallback) + " در پیام‌های ربات با نسخه‌ی پرمیوم نمایش داده می‌شه.",
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: "➕ ثبت ایموجی دیگر", callback_data: "sudo:emoji" }],
            [{ text: "📋 فهرست ایموجی‌ها", callback_data: "sudo:emoji:list" }],
            BACK_ROW,
          ],
        },
      },
    );
    return true;
  }

  await clearState(env, msg.from.id);
  return false;
}
