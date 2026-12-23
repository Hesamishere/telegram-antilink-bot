// Sudo panel: "💎 افزودن ایموجی پرمیوم".
// Flow (private chat with the sudo user only):
//   1) bot asks for a random normal emoji          -> state await_fallback
//   2) bot asks for the premium (custom) emoji      -> state await_custom
//   3) the pair is stored in D1 (premium_emojis) and, from then on, every
//      occurrence of the normal emoji in bot messages is sent as the premium one.
//   4) the panel offers "register another" so the cycle can repeat.
import {
  deleteCustomEmoji, ensureEmojiTable, listCustomEmoji,
  loadCustomEmoji, normalizeEmoji, saveCustomEmoji, resetCustomEmoji, listKnownEmojiGlyphs, listBotCoreEmojiGlyphs, getCustomEmojiRegistry,
} from "./emoji.js";
import { telegramRequest } from "./telegram.js";

const EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)/u;
const SEGMENTER = typeof Intl !== "undefined" && Intl.Segmenter
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
const tg = telegramRequest;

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
  const value = String(text || "")
    .replace(/[\u200B\u200C\u2060\uFEFF]/gu, "")
    .trim();
  if (!value) return null;

  // Remove presentation selectors for validation; they do not represent
  // an additional emoji. Keep ZWJ and skin-tone modifiers for compound emoji.
  const normalized = value.replace(/[\uFE0E\uFE0F]/gu, "");
  const singleGraphemeEmoji =
    /^(?:\p{Extended_Pictographic}(?:\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2}|[0-9#*]\u20E3)$/u;

  if (SEGMENTER) {
    const parts = [...SEGMENTER.segment(value)].map((part) => part.segment);
    if (parts.length !== 1) return null;
  }

  return singleGraphemeEmoji.test(normalized) ? value : null;
}

function customEmojiEntity(msg) {
  return [...(msg.entities || []), ...(msg.caption_entities || [])].find((e) => e.type === "custom_emoji");
}

const encG = (glyph) => [...String(glyph)].map((c) => c.codePointAt(0).toString(16)).join("-");
// Accepts the compact hex form and the legacy percent-encoded form still present on old panels.
const decG = (value) => {
  const raw = String(value);
  if (raw.includes("%")) return decodeURIComponent(raw);
  if (!/^[0-9a-f]+(?:-[0-9a-f]+)*$/i.test(raw)) throw new Error("bad glyph");
  return String.fromCodePoint(...raw.split("-").map((h) => parseInt(h, 16)));
};
const BACK_ROW = [{ text: "⬅️ بازگشت به پنل", callback_data: "menu:admin" }];
const BOT_EMOJI_CANDIDATES = ["🟢","🔴","✅","❌","➕","🗑️","⚙️","📁","⬅️","🎮","📋","📊","📢","🔗","⭐","🎲","🎰","🧠","❓","🔤","🔎","⚖️","🎯","🤫","🔕","⚔️","🏟️","🎡","🔄"];
const MISSING_PAGE_SIZE = 20;
const MANAGE_PAGE_SIZE = 18;
async function ensurePickTable(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS emoji_panel_pick_state (user_id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, message_id INTEGER NOT NULL, page INTEGER NOT NULL DEFAULT 0)").run();
}
async function setPickPanel(env,userId,chatId,messageId,page) {
  await ensurePickTable(env);
  await env.DB.prepare("INSERT INTO emoji_panel_pick_state(user_id,chat_id,message_id,page) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET chat_id=excluded.chat_id,message_id=excluded.message_id,page=excluded.page")
    .bind(String(userId),String(chatId),Number(messageId),Number(page||0)).run();
}
async function getPickPanel(env,userId) {
  await ensurePickTable(env);
  return env.DB.prepare("SELECT chat_id,message_id,page FROM emoji_panel_pick_state WHERE user_id=?").bind(String(userId)).first();
}
async function clearPickPanel(env,userId) {
  await ensurePickTable(env);
  await env.DB.prepare("DELETE FROM emoji_panel_pick_state WHERE user_id=?").bind(String(userId)).run();
}

// Import only unmapped custom emoji from the Telegram emoji pack.
async function importRestrictedEmojiPack(env, chatId, messageId) {
  const status = (text) => tg(env, "editMessageText", { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "⬅️ بازگشت به مدیریت ایموجی‌ها", callback_data: "sudo:emoji:managepage:0" }], BACK_ROW] } });
  await status("⏳ <b>در حال دریافت پک ایموجی...</b>\n\nلطفاً کمی صبر کن.");
  try {
    const pack = await tg(env, "getStickerSet", { name: "RestrictedEmoji" });
    const stickers = Array.isArray(pack?.stickers) ? pack.stickers : [];
    await ensureEmojiTable(env);
    await loadCustomEmoji(env, { force: true });
    const known = new Set(Object.keys(getCustomEmojiRegistry()).map(normalizeEmoji));
    const seen = new Set();
    const additions = [];
    let duplicates = 0;
    let invalid = 0;
    for (const sticker of stickers) {
      const fallback = normalizeEmoji(sticker?.emoji || "");
      const emojiId = String(sticker?.custom_emoji_id || "").trim();
      if (!fallback || !emojiId || !singleEmoji(fallback)) { invalid++; continue; }
      if (known.has(fallback) || seen.has(fallback)) { duplicates++; continue; }
      seen.add(fallback);
      additions.push({ fallback, emojiId });
    }
    let inserted = 0;
    for (let offset = 0; offset < additions.length; offset += 80) {
      const chunk = additions.slice(offset, offset + 80);
      const statements = chunk.map(item => env.DB.prepare(
        "INSERT OR IGNORE INTO premium_emojis(fallback,emoji_id,created_by,created_at) VALUES(?,?,?,?)"
      ).bind(item.fallback, item.emojiId, String(chatId), Math.floor(Date.now() / 1000)));
      const results = await env.DB.batch(statements);
      inserted += results.filter(result => Number(result?.meta?.changes || 0) > 0).length;
    }
    await loadCustomEmoji(env, { force: true });
    await status("✅ <b>واردسازی پک انجام شد.</b>\n\n📦 تعداد ایموجی‌های پک: <b>" + stickers.length + "</b>\n➕ شناسه‌های جدید ثبت‌شده: <b>" + inserted + "</b>\n♻️ تکراری یا دارای شناسه قبلی: <b>" + duplicates + "</b>\n⚠️ موارد نامعتبر یا بدون شناسه: <b>" + invalid + "</b>\n\nشناسه‌های قبلی بدون تغییر باقی ماندند.");
  } catch (error) {
    console.log("emoji pack import failed", error?.message || String(error));
    await status("❌ <b>واردسازی پک انجام نشد.</b>\n\n" + esc(error?.message || String(error)) + "\n\nبررسی کن ربات به Telegram API دسترسی داشته باشد.");
  }
}


function asciiJson(value) {
  return JSON.stringify(value).replace(/[^\x00-\x7F]/gu, char => {
    const point = char.codePointAt(0);
    if (point <= 0xFFFF) return '\\u' + point.toString(16).padStart(4, '0');
    const adjusted = point - 0x10000;
    const high = 0xD800 + (adjusted >> 10);
    const low = 0xDC00 + (adjusted & 0x3FF);
    return '\\u' + high.toString(16) + '\\u' + low.toString(16);
  });
}

async function exportPremiumEmojiMappings(env, chatId) {
  await ensureEmojiTable(env);
  const [premiumRows, disabledRows] = await Promise.all([
    env.DB.prepare("SELECT fallback, emoji_id FROM premium_emojis ORDER BY fallback").all(),
    env.DB.prepare("SELECT fallback FROM premium_emoji_disabled ORDER BY fallback").all(),
  ]);
  const premium = (premiumRows.results || []).map(row => ({
    fallback: normalizeEmoji(row.fallback),
    emoji_id: String(row.emoji_id || '').trim(),
  })).filter(row => row.fallback && row.emoji_id);
  const disabled = (disabledRows.results || []).map(row => normalizeEmoji(row.fallback)).filter(Boolean);
  const chunks = [];
  let current = { v: 1, premium: [], disabled: [] };
  const command = value => '/importpremiumemojis ' + asciiJson(value);
  const add = (kind, value) => {
    const candidate = { ...current, [kind]: [...current[kind], value] };
    if (command(candidate).length > 3500 && (current.premium.length || current.disabled.length)) {
      chunks.push(current);
      current = { v: 1, premium: [], disabled: [] };
    }
    current[kind].push(value);
  };
  for (const row of premium) add('premium', row);
  for (const glyph of disabled) add('disabled', glyph);
  if (current.premium.length || current.disabled.length) chunks.push(current);
  for (const chunk of chunks) {
    await tg(env, 'sendMessage', { chat_id: chatId, text: command(chunk) });
  }
  await tg(env, 'sendMessage', {
    chat_id: chatId,
    text: '✅ خروجی انتقال آماده شد. ' + chunks.length +
      ' پیام فرمان ارسال شد. همهٔ پیام‌های بالا را به ربات Guardian Serverless فوروارد کن تا شناسه‌ها و وضعیت غیرفعال‌سازی دقیقاً منتقل شوند. تعداد نگاشت‌ها: ' +
      premium.length + ' · غیرفعال‌ها: ' + disabled.length + '.',
  });
}

async function showManage(env,chatId,messageId,page=0) {
  await loadCustomEmoji(env,{force:true});
  const all=listKnownEmojiGlyphs();
  const map=getCustomEmojiRegistry();
  const pages=Math.max(1,Math.ceil(all.length/MANAGE_PAGE_SIZE));
  const current=Math.max(0,Math.min(pages-1,Number(page)||0));
  const slice=all.slice(current*MANAGE_PAGE_SIZE,(current+1)*MANAGE_PAGE_SIZE);
  const keyboard=slice.map(glyph=>[{text:glyph+(map[normalizeEmoji(glyph)]?" 💎":""),callback_data:"sudo:emoji:manage:"+encG(glyph)}]);
  const nav=[];
  if(current>0) nav.push({text:"⬅️ قبلی",callback_data:"sudo:emoji:managepage:"+(current-1)});
  if(current<pages-1) nav.push({text:"بعدی ➡️",callback_data:"sudo:emoji:managepage:"+(current+1)});
  if(nav.length) keyboard.push(nav);
  keyboard.push([{text:"➕ افزودن ایموجی دلخواه",callback_data:"sudo:emoji"}],[{text:"📤 انتقال ایموجی‌ها",callback_data:"sudo:emoji:export"}],BACK_ROW);
  return tg(env,"editMessageText",{chat_id:chatId,message_id:messageId,parse_mode:"HTML",
    text:"💎 <b>مدیریت ایموجی‌های ربات</b>\n\nایموجی موردنظر را انتخاب کن. 💎 یعنی نگاشت پرمیوم دارد.\nصفحه "+(current+1)+" از "+pages+" · "+all.length+" ایموجی",
    reply_markup:{inline_keyboard:keyboard}});
}
async function showEmojiDetail(env,chatId,messageId,glyph) {
  await loadCustomEmoji(env,{force:true});
  const map=getCustomEmojiRegistry();
  const premium=Boolean(map[normalizeEmoji(glyph)]);
  return tg(env,"editMessageText",{chat_id:chatId,message_id:messageId,parse_mode:"HTML",
    text:"🧩 <b>مدیریت "+esc(glyph)+"</b>\n\nوضعیت: "+(premium?"💎 نسخهٔ پرمیوم فعال است":"نسخهٔ معمولی فعال است"),
    reply_markup:{inline_keyboard:[
      [{text:"✏️ تغییر نسخهٔ پرمیوم",callback_data:"sudo:emoji:managechange:"+encG(glyph)}],
      ...(premium?[[{text:"🗑 حذف نگاشت پرمیوم",callback_data:"sudo:emoji:reset:"+encG(glyph)}]]:[]),
      [{text:"📋 فهرست ایموجی‌ها",callback_data:"sudo:emoji:managepage:0"}],BACK_ROW
    ]}});
}
async function showMissing(env,chatId,messageId,page=0) {
  await loadCustomEmoji(env,{force:true});
  const registered=new Set(Object.keys(getCustomEmojiRegistry()).map(normalizeEmoji));
  const missing=[...new Set(listBotCoreEmojiGlyphs().map(normalizeEmoji))]
    .filter(glyph=>glyph && !registered.has(glyph));
  const pages=Math.max(1,Math.ceil(missing.length/MISSING_PAGE_SIZE));
  const current=Math.max(0,Math.min(pages-1,Number(page)||0));
  const slice=missing.slice(current*MISSING_PAGE_SIZE,(current+1)*MISSING_PAGE_SIZE);
  const keyboard=slice.map(glyph=>[{text:glyph,callback_data:"sudo:emoji:pick:"+encG(glyph)}]);
  const nav=[];
  if(current>0) nav.push({text:"⬅️ قبلی",callback_data:"sudo:emoji:missing:"+(current-1)});
  if(current<pages-1) nav.push({text:"بعدی ➡️",callback_data:"sudo:emoji:missing:"+(current+1)});
  if(nav.length) keyboard.push(nav);
  keyboard.push([{text:"➕ افزودن دستی ایموجی",callback_data:"sudo:emoji"}],BACK_ROW);
  const payload={chat_id:chatId,message_id:messageId,text:"🧩 <b>ایموجی‌های کاستوم‌نشده در ربات</b>\n\nیکی از ایموجی‌ها رو انتخاب کن؛ بعد فقط نسخهٔ کاستوم همون ایموجی رو بفرست.\nصفحه "+(current+1)+" از "+pages+" · "+missing.length+" ایموجی باقی‌مانده",parse_mode:"HTML",reply_markup:{inline_keyboard:keyboard}};
  return tg(env,"editMessageText",payload);
}

const CANCEL_KEYBOARD = { inline_keyboard: [[{ text: "❌ لغو", callback_data: "sudo:emoji:cancel" }], BACK_ROW] };

function startText() {
  return "💎 <b>افزودن ایموجی پرمیوم</b>\n\n" +
    "مرحله ۱ از ۲: یک <b>ایموجی معمولی (رندوم)</b> بفرست؛ همونی که می‌خوای در پیام‌های ربات با نسخه پرمیومش جایگزین بشه.\n\n" +
    "فقط یک ایموجی بفرست. برای لغو /cancel بزن.";
}

async function showStart(env, chatId, messageId) {
  const payload = { chat_id: chatId, text: startText(), parse_mode: "HTML", reply_markup: { inline_keyboard: [...CANCEL_KEYBOARD.inline_keyboard, [{ text: "📤 انتقال ایموجی‌ها", callback_data: "sudo:emoji:export" }]] } };
  if (!messageId) throw new Error("Emoji panel message id is required for in-place editing.");
  return tg(env, "editMessageText", { ...payload, message_id: messageId });
}

async function listText(env) {
  const rows = await listCustomEmoji(env, 30);
  if (!rows.length) return { text: "📋 <b>ایموجی‌های پرمیوم ثبت‌شده</b>\n\nهنوز چیزی ثبت نشده.", rows };
  const lines = rows.map((row, index) => `${index + 1}. ${esc(row.fallback)} ← <code>${esc(row.emoji_id)}</code>`);
  return { text: "📋 <b>ایموجی‌های پرمیوم ثبت‌شده</b>\n\n" + lines.join("\n") + "\n\nبرای حذف، روی دکمه‌ی مربوطه بزن.", rows };
}

async function showList(env, chatId, messageId) {
  const { text, rows } = await listText(env);
  const keyboard = rows.map((row) => [
    { text: "✏️ تغییر " + row.fallback, callback_data: "sudo:emoji:change:" + row.id },
    { text: "🗑 حذف", callback_data: "sudo:emoji:del:" + row.id },
  ]);
  keyboard.push([{ text: "➕ ثبت ایموجی جدید", callback_data: "sudo:emoji" }], [{ text: "📤 انتقال ایموجی‌ها", callback_data: "sudo:emoji:export" }], BACK_ROW);
  const payload = { chat_id: chatId, text, parse_mode: "HTML", reply_markup: { inline_keyboard: keyboard } };
  return tg(env, "editMessageText", { ...payload, message_id: messageId });
}

// Handles callback_data starting with "sudo:emoji". Returns true when handled.
export async function handleEmojiPanelCallback(env, q, isSudo) {
  const data = String(q?.data || "");
  if (!data.startsWith("sudo:emoji")) return false;
  const chatId = q.message?.chat?.id;
  const messageId = q.message?.message_id;
  if (!isSudo) {
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "🔒 این بخش فقط برای مدیر اصلی در دسترس است.", show_alert: true });
    return true;
  }
  if (!chatId || q.message?.chat?.type !== "private") {
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "💬 این پنل فقط در گفت‌وگوی خصوصی با ربات کار می‌کند.", show_alert: true });
    return true;
  }
  await tg(env, "answerCallbackQuery", { callback_query_id: q.id });
  await loadCustomEmoji(env, { force: true });

  if (data === "sudo:emoji:export") {
    await clearState(env, q.from.id);
    await clearPickPanel(env, q.from.id);
    await exportPremiumEmojiMappings(env, chatId);
  } else if (data === "sudo:emoji:importpack") {
    await importRestrictedEmojiPack(env, chatId, messageId);
  } else if (data.startsWith("sudo:emoji:missing")) {
    const page=Number(data.split(":")[3]||0);
    await clearState(env,q.from.id); await clearPickPanel(env,q.from.id);
    await setPickPanel(env,q.from.id,chatId,messageId,page);
    await showMissing(env,chatId,messageId,page);
  } else if (data.startsWith("sudo:emoji:pick:")) {
    let fallback; try { fallback=normalizeEmoji(decG(data.slice("sudo:emoji:pick:".length))); } catch {}
    if(!fallback) { await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"⚠️ ایموجی نامعتبر است.",show_alert:true}); return true; }
    const prior=await getPickPanel(env,q.from.id);
    await setState(env,q.from.id,"await_custom",fallback);
    await setPickPanel(env,q.from.id,chatId,messageId,prior?.page||0);
    await tg(env,"editMessageText",{chat_id:chatId,message_id:messageId,parse_mode:"HTML",
      text: "🧩 ایموجی انتخاب‌شده: " + esc(fallback) + "\n\nحالا فقط نسخهٔ <b>کاستوم / پرمیوم</b> همین ایموجی را بفرست. پس از ثبت، همین پنل به‌روزرسانی می‌شود.",
      reply_markup:{inline_keyboard:[[{text:"❌ لغو",callback_data:"sudo:emoji:cancel"}],BACK_ROW]}});
  } else if (data.startsWith("sudo:emoji:managepage:")) {
    await showManage(env,chatId,messageId,Number(data.split(":")[3]||0));
  } else if (data.startsWith("sudo:emoji:manage:")) {
    let glyph; try { glyph=decG(data.slice("sudo:emoji:manage:".length)); } catch {}
    if(glyph) await showEmojiDetail(env,chatId,messageId,glyph);
  } else if (data.startsWith("sudo:emoji:managechange:")) {
    let glyph; try { glyph=decG(data.slice("sudo:emoji:managechange:".length)); } catch {}
    if(!glyph) return true;
    await setState(env,q.from.id,"await_custom",normalizeEmoji(glyph));
    await setPickPanel(env,q.from.id,chatId,messageId,-3);
    await tg(env,"editMessageText",{chat_id:chatId,message_id:messageId,parse_mode:"HTML",text:"✏️ نسخهٔ پرمیوم برای <b>"+esc(glyph)+"</b> را بفرست.",reply_markup:{inline_keyboard:[[{text:"❌ لغو",callback_data:"sudo:emoji:cancel"}],BACK_ROW]}});
  } else if (data.startsWith("sudo:emoji:reset:")) {
    let glyph; try { glyph=decG(data.slice("sudo:emoji:reset:".length)); } catch {}
    if(glyph) { await resetCustomEmoji(env,glyph,q.from.id); await showEmojiDetail(env,chatId,messageId,glyph); }
  } else if (data.startsWith("sudo:emoji:change:")) {
    const id = Number(data.slice("sudo:emoji:change:".length));
    const row = (await listCustomEmoji(env, 500)).find((item) => Number(item.id) === id);
    if (!row) {
      await tg(env, "editMessageText", { chat_id: chatId, message_id: messageId, text: "📭 این ایموجی دیگر در فهرست وجود ندارد.", reply_markup: { inline_keyboard: [[{ text: "📋 بازخوانی فهرست", callback_data: "sudo:emoji:list" }], BACK_ROW] } });
      return true;
    }
    await setState(env, q.from.id, "await_custom", row.fallback);
    await setPickPanel(env, q.from.id, chatId, messageId, -1);
    await tg(env, "editMessageText", {
      chat_id: chatId, message_id: messageId, parse_mode: "HTML",
      text: "✏️ تغییر ایموجی <b>" + esc(row.fallback) + "</b>\n\nنسخهٔ جدید <b>کاستوم / پرمیوم</b> همین ایموجی را بفرست. پس از ثبت، فهرست همین‌جا به‌روزرسانی می‌شود.",
      reply_markup: { inline_keyboard: [[{ text: "❌ لغو", callback_data: "sudo:emoji:cancel" }], BACK_ROW] },
    });
  } else if (data === "sudo:emoji") {
    await setState(env, q.from.id, "await_fallback");
    await setPickPanel(env, q.from.id, chatId, messageId, -2);
    await showStart(env, chatId, messageId);
  } else if (data === "sudo:emoji:cancel") {
    await clearState(env, q.from.id);
    await clearPickPanel(env, q.from.id);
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
  const panel = await getPickPanel(env, msg.from.id);
  // The flow is private-chat and sudo scoped; accept a normal message while
  // registration is active. Requiring a reply to an edited panel message made
  // the advertised "send an emoji" flow silently ignore ordinary messages.
  if (!panel?.message_id || String(panel.chat_id) !== String(chatId)) return false;
  const reply = (body, extra = {}) => tg(env, "editMessageText", {
    chat_id: panel.chat_id, message_id: panel.message_id, text: body, parse_mode: "HTML", ...extra,
  });

  if (/^\/cancel(?:@\w+)?$/i.test(text) || text === "لغو") {
    await clearState(env, msg.from.id);
    await reply("❌ ثبت ایموجی لغو شد.", {
      reply_markup: { inline_keyboard: [[{ text: "➕ ثبت ایموجی", callback_data: "sudo:emoji" }], BACK_ROW] },
    });
    await clearPickPanel(env, msg.from.id);
    return true;
  }
  // Any other command leaves the flow and is processed normally (e.g. /start).
  if (text.startsWith("/")) { await clearState(env, msg.from.id); await clearPickPanel(env, msg.from.id); return false; }

  if (state.step === "await_fallback") {
    if (customEmojiEntity(msg)) {
      await reply("⚠️ این ایموجی پرمیوم است. ابتدا یک ایموجی <b>معمولی</b> بفرست؛ نسخهٔ پرمیوم را در مرحلهٔ بعد دریافت می‌کنم.", { reply_markup: CANCEL_KEYBOARD });
      return true;
    }
    const emoji = singleEmoji(msg.text);
    if (!emoji) {
      await reply("⚠️ فقط <b>یک</b> ایموجی معمولی بفرست؛ بدون متن اضافه.", { reply_markup: CANCEL_KEYBOARD });
      return true;
    }
    await setState(env, msg.from.id, "await_custom", normalizeEmoji(emoji));
    await reply(
      "✅ ایموجی معمولی: " + esc(emoji) + "\n\n" +
      "مرحلهٔ ۲ از ۲: حالا <b>ایموجی پرمیوم (کاستوم)</b> را بفرست؛ همان ایموجی‌ای که از این پس در پیام‌های ربات نمایش داده می‌شود.",
      { reply_markup: CANCEL_KEYBOARD },
    );
    return true;
  }

  if (state.step === "await_custom") {
    const entity = customEmojiEntity(msg);
    if (!entity?.custom_emoji_id) {
      await reply("⚠️ ایموجی پرمیوم شناسایی نشد. یک <b>ایموجی کاستوم (پرمیوم)</b> بفرست.", { reply_markup: CANCEL_KEYBOARD });
      return true;
    }
    const emojiId = String(entity.custom_emoji_id);
    try {
      const stickers = await tg(env, "getCustomEmojiStickers", { custom_emoji_ids: [emojiId] });
      if (Array.isArray(stickers) && !stickers.length) {
        await reply("⚠️ این ایموجی پرمیوم معتبر نیست. یکی دیگر بفرست.", { reply_markup: CANCEL_KEYBOARD });
        return true;
      }
    } catch (error) {
      console.log("custom emoji validation skipped", error?.message || String(error));
    }
    const fallback = state.fallback;
    await saveCustomEmoji(env, fallback, emojiId, msg.from.id);
    const pickedPanel=await getPickPanel(env,msg.from.id);
    await clearState(env,msg.from.id);
    await clearPickPanel(env,msg.from.id);
    if(pickedPanel) {
      try {
        if (Number(pickedPanel.page) === -3) {
          await showManage(env,pickedPanel.chat_id,pickedPanel.message_id,0);
        } else if (Number(pickedPanel.page) === -1 || Number(pickedPanel.page) === -2) {
          await showList(env, pickedPanel.chat_id, pickedPanel.message_id);
        } else {
          await showMissing(env, pickedPanel.chat_id, pickedPanel.message_id, pickedPanel.page);
        }
        return true;
      } catch(error) { console.log("emoji panel refresh failed",error?.message||String(error)); }
    }
    await reply(
      "✅ <b>ایموجی پرمیوم ثبت شد.</b>\n\n" +
      "ایموجی معمولی: " + esc(fallback) + "\n" +
      "شناسه: <code>" + esc(emojiId) + "</code>\n\n" +
      "از این پس " + esc(fallback) + " در پیام‌های ربات با نسخهٔ پرمیوم نمایش داده می‌شود.",
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: "➕ ثبت ایموجی دیگر", callback_data: "sudo:emoji" }],
            [{ text: "📋 فهرست ایموجی‌های پرمیوم", callback_data: "sudo:emoji:list" }],
            BACK_ROW,
          ],
        },
      },
    );
    return true;
  }

  await clearState(env, msg.from.id);
  await clearPickPanel(env, msg.from.id);
  return false;
}
