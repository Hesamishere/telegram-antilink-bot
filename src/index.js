const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

async function tg(env, method, payload = {}) {
  const res = await fetch(API(env.BOT_TOKEN, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || `Telegram API error: ${method}`);
  return data.result;
}

const DEFAULT_WELCOME = "سلام {name} 👋\nبه گروه {group} خوش اومدی.";
const BAD_WORDS = [
  "کیر", "کیری", "کون", "کونی", "جنده", "کسکش", "کصکش", "کسخل",
  "مادرجنده", "حرومزاده", "گاییدم", "پدرسگ", "fuck", "shit",
];
const LINK_RE = /https?:\/\/|www\.|t\.me\/|telegram\.me\/|\b[\w-]+\.(com|ir|org|net|io|me|xyz|info)\b/i;
const FULL_PERMISSIONS = {
  can_send_messages: true, can_send_audios: true, can_send_documents: true,
  can_send_photos: true, can_send_videos: true, can_send_video_notes: true,
  can_send_voice_notes: true, can_send_polls: true, can_send_other_messages: true,
  can_add_web_page_previews: true, can_invite_users: true,
};

async function config(env, chatId) {
  const row = await env.DB.prepare(
    "SELECT config_json FROM group_settings WHERE chat_id = ?"
  ).bind(String(chatId)).first();
  if (!row) return {};
  try { return JSON.parse(row.config_json); } catch { return {}; }
}

async function saveConfig(env, chatId, cfg) {
  await env.DB.prepare(
    "INSERT INTO group_settings (chat_id, config_json) VALUES (?, ?) " +
    "ON CONFLICT(chat_id) DO UPDATE SET config_json = excluded.config_json"
  ).bind(String(chatId), JSON.stringify(cfg)).run();
}

async function send(env, chatId, text, extra = {}) {
  return tg(env, "sendMessage", { chat_id: chatId, text, ...extra });
}

async function isAdmin(env, chatId, userId) {
  const m = await tg(env, "getChatMember", { chat_id: chatId, user_id: userId });
  return ["administrator", "creator"].includes(m.status);
}

async function adminOnly(env, msg) {
  if (msg.sender_chat && String(msg.sender_chat.id) === String(msg.chat.id)) return true;
  if (!msg.from) return false;
  return isAdmin(env, msg.chat.id, msg.from.id);
}

function mention(user) {
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || "کاربر";
  return `<a href="tg://user?id=${user.id}">${escapeHtml(name)}</a>`;
}
function escapeHtml(s) {
  return String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function collapse(s) { return s.replace(/(.)\1+/gu, "$1"); }
const BAD = new Set(BAD_WORDS.map(collapse));
function hasSwear(text) {
  const t = String(text || "").replaceAll("ي", "ی").replaceAll("ك", "ک")
    .replace(/\u200c/g, " ").replace(/[\u064b-\u065f\u0640]/g, "").toLowerCase();
  return [...t.matchAll(/[\p{L}\p{N}_]+/gu)].some(m => BAD.has(collapse(m[0])));
}
function hasLink(msg) {
  const entities = [...(msg.entities || []), ...(msg.caption_entities || [])];
  return entities.some(e => ["url", "text_link"].includes(e.type)) ||
    LINK_RE.test(msg.text || msg.caption || "");
}
const COMMAND_ALIASES = {
  start: ["شروع"], help: ["راهنما","کمک"],
  mute: ["سکوت","میوت"], unmute: ["رفع_سکوت","آنمیوت"],
  lock: ["قفل"], unlock: ["بازکردن_قفل","رفع_قفل"],
  tag: ["لقب"], untag: ["حذف_لقب"],
  vip: ["ویژه"], unvip: ["حذف_ویژه"], viplist: ["لیست_ویژه"],
  setwelcome: ["تنظیم_خوشامد"], setchannel: ["تنظیم_کانال"],
  antilink: ["ضدلینک"], antiswear: ["ضدفحش"], welcome: ["خوشامد"],
  ping: ["پینگ"], price: ["قیمت"], dollar: ["دلار"],
  warn: ["اخطار"], warnings: ["اخطارها"], resetwarn: ["پاک_اخطار"],
  id: ["شناسه","آیدی","ایدی"],
  spin: ["چرخش","اسپین"]
};
const COMMANDS = new Set([
  "start","help","mute","unmute","lock","unlock","tag","untag","vip","unvip",
  "viplist","setwelcome","setchannel","antilink","antiswear","welcome",
  "ping","price","dollar","market","warn","warnings","resetwarn","id","spin"
]);
const COMMAND_LOOKUP = new Map();
for (const name of COMMANDS) COMMAND_LOOKUP.set(name, name);
for (const [name, aliases] of Object.entries(COMMAND_ALIASES)) {
  for (const alias of aliases) COMMAND_LOOKUP.set(alias, name);
}
const MARKET_ALIASES = [
  { re: /^(?:قیمت[ ]+)?(?:دلار|تتر)$/u, currency: "usdt" },
  { re: /^(?:قیمت[ ]+)?(?:بیت[ ]*کوین|بیتکوین)$/u, currency: "btc" },
  { re: /^(?:قیمت[ ]+)?(?:اتریوم|اتر)$/u, currency: "eth" },
  { re: /^(?:قیمت[ ]+)?(?:بایننس[ ]*کوین|بی[ ]*ان[ ]*بی)$/u, currency: "bnb" },
  { re: /^(?:قیمت[ ]+)?(?:ریپل|ایکس[ ]*آر[ ]*پی)$/u, currency: "xrp" },
  { re: /^(?:قیمت[ ]+)?سولانا$/u, currency: "sol" },
  { re: /^(?:قیمت[ ]+)?ترون$/u, currency: "trx" },
  { re: /^(?:قیمت[ ]+)?(?:دوج[ ]*کوین|دوج)$/u, currency: "doge" },
  { re: /^(?:قیمت[ ]+)?(?:تون|تون[ ]*کوین)$/u, currency: "ton" },
  { re: /^(?:قیمت[ ]+)?(?:کاردانو|آدا|ادا)$/u, currency: "ada" },
  { re: /^(?:قیمت[ ]+)?(?:لایت[ ]*کوین|لایتکوین)$/u, currency: "ltc" },
];
function commandOf(text = "") {
  const raw = String(text).trim().replaceAll("ي", "ی").replaceAll("ك", "ک");
  const market = MARKET_ALIASES.find(item => item.re.test(raw));
  if (market) return { name: "market", args: market.currency };
  const m = raw.match(/^(?:[/.])?([\p{L}a-z0-9_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/iu);
  if (!m) return null;
  const token = m[1].toLowerCase();
  const name = COMMAND_LOOKUP.get(token);
  if (!name) return null;
  let args = (m[2] || "").trim();
  args = args.replace(/^روشن\b/u, "on").replace(/^خاموش\b/u, "off");
  return { name, args, token };
}
function parseDuration(input) {
  if (!input) return 1800;
  if (/^(forever|permanent|دائمی)$/iu.test(input)) return 0;
  const m = String(input).match(/^(\d+)(m|min|minute|minutes|h|hr|hour|hours|d|day|days)?$/i);
  if (!m) return null;
  const unit = (m[2] || "m").toLowerCase();
  const seconds = Number(m[1]) * (unit.startsWith("h") ? 3600 : unit.startsWith("d") ? 86400 : 60);
  return seconds >= 30 && seconds <= 366*86400 ? seconds : null;
}
function repliedUser(msg) {
  return msg.reply_to_message?.from || null;
}
function mentionedUser(msg) {
  const entities = msg.entities || [];
  for (const entity of entities) {
    if (entity.type === "text_mention" && entity.user) return entity.user;
  }
  return null;
}
function mentionedUsername(msg) {
  const text = msg.text || "";
  const entity = (msg.entities || []).find(e => e.type === "mention");
  if (!entity) return null;
  const username = text.slice(entity.offset, entity.offset + entity.length);
  return username.replace(/^@/, "").toLowerCase() || null;
}
async function rememberGroupUser(env, msg) {
  if (!msg.from || msg.from.is_bot || msg.sender_chat) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS group_users (chat_id TEXT NOT NULL, user_id TEXT NOT NULL, username TEXT, first_name TEXT, last_name TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(chat_id, user_id))"
  ).run();
  await env.DB.prepare(
    "INSERT INTO group_users (chat_id,user_id,username,first_name,last_name,updated_at) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP) " +
    "ON CONFLICT(chat_id,user_id) DO UPDATE SET username=excluded.username, first_name=excluded.first_name, last_name=excluded.last_name, updated_at=CURRENT_TIMESTAMP"
  ).bind(String(msg.chat.id),String(msg.from.id),msg.from.username ? msg.from.username.toLowerCase() : null,msg.from.first_name || "",msg.from.last_name || "").run();
}
async function commandTarget(env, msg) {
  if (msg.reply_to_message?.from) return msg.reply_to_message.from;
  const direct = mentionedUser(msg);
  if (direct) return direct;
  const username = mentionedUsername(msg);
  if (username) {
    const row = await env.DB.prepare(
      "SELECT user_id, username, first_name, last_name FROM group_users WHERE chat_id=? AND username=? ORDER BY updated_at DESC LIMIT 1"
    ).bind(String(msg.chat.id),username).first();
    if (row) return { id:Number(row.user_id), username:row.username, first_name:row.first_name, last_name:row.last_name };
  }
  return null;
}
async function requireAdmin(env, msg) {
  try {
    if (await adminOnly(env, msg)) return true;
    await send(env, msg.chat.id, "فقط ادمین‌ها.");
  } catch {
    await send(env, msg.chat.id, "نتونستم دسترسی ادمین رو بررسی کنم. دسترسی ربات رو چک کن.");
  }
  return false;
}
async function getWarnings(env, chatId, userId) {
  const cfg = await config(env, chatId);
  return Number(cfg.warnings?.[String(userId)] || 0);
}
async function addWarning(env, chatId, userId) {
  const cfg = await config(env, chatId);
  cfg.warnings ||= {};
  const count = Math.min(3, Number(cfg.warnings[String(userId)] || 0) + 1);
  cfg.warnings[String(userId)] = count;
  await saveConfig(env, chatId, cfg);
  return count;
}
async function clearWarnings(env, chatId, userId) {
  const cfg = await config(env, chatId);
  if (cfg.warnings) delete cfg.warnings[String(userId)];
  await saveConfig(env, chatId, cfg);
}
async function warnAndDelete(env, ctx, chatId, user, reason, markup) {
  const count = await addWarning(env, chatId, user.id);
  let text;
  if (count >= 3) {
    await tg(env, "restrictChatMember", { chat_id: chatId, user_id: user.id, permissions: { can_send_messages: false }, until_date: Math.floor(Date.now()/1000)+1800 });
    await clearWarnings(env, chatId, user.id);
    text = `${mention(user)} تخلف: ${escapeHtml(reason)}. سومین اخطار ثبت شد؛ کاربر برای ۳۰ دقیقه میوت شد.`;
  } else {
    text = `${mention(user)} تخلف: ${escapeHtml(reason)}. اخطار ${count}/3.`;
  }
  const sent = await send(env, chatId, text, { parse_mode: "HTML", ...(markup ? { reply_markup: markup } : {}) });
  ctx.waitUntil((async () => {
    await new Promise(resolve => setTimeout(resolve, 20000));
    try { await tg(env, "deleteMessage", { chat_id: chatId, message_id: sent.message_id }); } catch {}
  })());
}

async function handleCommand(env, ctx, msg, cmd) {
  const chatId = msg.chat.id;
  const reply = (text, extra = {}) => send(env, chatId, text, {
    ...extra,
    reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true },
  });
  const cfg = await config(env, chatId);
  let cleanArgs = cmd.args || "";
  const mentionEntity = (msg.entities || []).find(e => e.type === "mention" || e.type === "text_mention");
  if (mentionEntity) {
    const mentionedText = msg.text.slice(mentionEntity.offset, mentionEntity.offset + mentionEntity.length);
    if (cleanArgs.startsWith(mentionedText)) cleanArgs = cleanArgs.slice(mentionedText.length).trim();
  }
  const args = cleanArgs ? cleanArgs.split(/\s+/) : [];
  const u = await commandTarget(env, msg);
  const adminCommands = new Set([
    "mute","unmute","lock","unlock","tag","untag","vip","unvip","viplist",
    "warn","warnings","resetwarn","setwelcome","setchannel","antilink","antiswear","welcome"
  ]);
  if (adminCommands.has(cmd.name) && !(await requireAdmin(env, msg))) return;

  switch (cmd.name) {
    case "start":
    case "help":
      return reply(
        "سکوت 30m / 2h / 1d / دائمی · رفع_سکوت\nقفل · بازکردن_قفل\nلقب @کاربر لقب · حذف_لقب\n" +
        "اخطار · اخطارها · پاک_اخطار · ویژه · حذف_ویژه · لیست_ویژه\nضدلینک روشن/خاموش · ضدفحش روشن/خاموش\n" +
        "خوشامد روشن/خاموش · تنظیم_خوشامد متن\nتنظیم_کانال @کانال · تنظیم_کانال off\nشناسه (ریپلای) · دلار · پینگ\nهمه دستورها با نام انگلیسی یا فارسی، با یا بدون / کار می‌کنند. برای هدف‌گیری، ریپلای یا منشن کاربر را بعد از دستور بگذار.");
    case "mute": {
      if (!u) return reply("روی پیام کاربر ریپلای کن. مثال: mute 30m");
      const duration = parseDuration(args[0]);
      if (duration === null) return reply("زمان نامعتبر است: 30m، 2h، 1d یا forever");
      const until = duration ? Math.floor(Date.now()/1000) + duration : 0;
      await tg(env, "restrictChatMember", {
        chat_id: chatId, user_id: u.id,
        permissions: { can_send_messages: false },
        ...(until ? { until_date: until } : {}),
      });
      return reply(duration ? `${mention(u)} برای ${args[0] || "۳۰ دقیقه"} میوت شد.` : `${mention(u)} دائمی میوت شد.`, { parse_mode: "HTML" });
    }
    case "unmute": {
      if (!u) return reply( "روی پیام کاربر ریپلای کن.");
      await tg(env, "restrictChatMember", { chat_id: chatId, user_id: u.id, permissions: FULL_PERMISSIONS });
      return reply( `${mention(u)} آنمیوت شد.`, { parse_mode: "HTML" });
    }
    case "lock":
      await tg(env, "setChatPermissions", { chat_id: chatId, permissions: { can_send_messages: false } });
      return reply( "گروه قفل شد.");
    case "unlock":
      await tg(env, "setChatPermissions", { chat_id: chatId, permissions: FULL_PERMISSIONS });
      return reply( "قفل گروه باز شد.");
    case "tag": {
      const title = cleanArgs.trim();
      if (!u || !title) return reply("روی پیام کاربر ریپلای کن یا منشنش کن و بنویس: /tag @username لقب");
      if ([...title].length > 16) return reply("تگ تلگرام حداکثر ۱۶ کاراکتر است.");
      if (/\p{Extended_Pictographic}/u.test(title)) return reply("تگ رسمی تلگرام نمی‌تواند ایموجی داشته باشد.");
      try {
        await tg(env, "setChatMemberTag", { chat_id: chatId, user_id: u.id, tag: title });
      } catch (e) {
        console.log("setChatMemberTag error", e?.message || String(e));
        return reply("ثبت تگ ناموفق بود. مطمئن شو ربات ادمین گروه است و دسترسی «Manage Tags» را دارد؛ کاربر هدف هم باید عضو عادی گروه باشد. جزئیات: " + String(e?.message || "خطای تلگرام").slice(0, 180));
      }
      cfg.tags ||= {};
      cfg.tags[String(u.id)] = title;
      await saveConfig(env, chatId, cfg);
      return reply(`تگ رسمی تلگرام برای ${mention(u)} ثبت شد: ${escapeHtml(title)}`, { parse_mode: "HTML" });
    }
    case "untag": {
      if (!u) return reply("روی پیام کاربر ریپلای کن یا منشنش کن.");
      try {
        await tg(env, "setChatMemberTag", { chat_id: chatId, user_id: u.id, tag: "" });
      } catch (e) {
        console.log("removeChatMemberTag error", e?.message || String(e));
        return reply("حذف تگ ناموفق بود. دسترسی Manage Tags ربات را بررسی کن. جزئیات: " + String(e?.message || "خطای تلگرام").slice(0, 180));
      }
      cfg.tags ||= {};
      delete cfg.tags[String(u.id)];
      await saveConfig(env, chatId, cfg);
      return reply(`تگ تلگرام ${mention(u)} حذف شد.`, { parse_mode: "HTML" });
    }
    case "warn": {
      if (!u) return reply("روی پیام کاربر ریپلای کن.");
      if (u.is_bot) return reply("برای ربات‌ها اخطار ثبت نمی‌شود.");
      const count = await addWarning(env, chatId, u.id);
      if (count >= 3) {
        await tg(env, "restrictChatMember", { chat_id: chatId, user_id: u.id, permissions: { can_send_messages: false }, until_date: Math.floor(Date.now()/1000)+1800 });
        await clearWarnings(env, chatId, u.id);
        return reply(`${mention(u)} سومین اخطار را گرفت و برای ۳۰ دقیقه میوت شد.`, { parse_mode: "HTML" });
      }
      return reply(`${mention(u)} اخطار ${count}/3 دریافت کرد.`, { parse_mode: "HTML" });
    }
    case "warnings": {
      if (!u) return reply("برای دیدن اخطارها روی پیام کاربر ریپلای کن.");
      return reply(`${mention(u)}: ${await getWarnings(env, chatId, u.id)}/3 اخطار.`, { parse_mode: "HTML" });
    }
    case "resetwarn": {
      if (!u) return reply("برای پاک کردن اخطارها روی پیام کاربر ریپلای کن.");
      await clearWarnings(env, chatId, u.id);
      return reply(`اخطارهای ${mention(u)} پاک شد.`, { parse_mode: "HTML" });
    }
    case "vip": {
      if (!u) return reply( "روی پیام کاربر ریپلای کن.");
      cfg.vips = [...new Set([...(cfg.vips || []), u.id])];
      await saveConfig(env, chatId, cfg);
      return reply( `${mention(u)} عضو ویژه شد.`, { parse_mode: "HTML" });
    }
    case "unvip":
      if (!u) return reply( "روی پیام کاربر ریپلای کن.");
      cfg.vips = (cfg.vips || []).filter(id => id !== u.id);
      await saveConfig(env, chatId, cfg);
      return reply( `${mention(u)} از اعضای ویژه حذف شد.`, { parse_mode: "HTML" });
    case "viplist":
      return (cfg.vips || []).length
        ? reply( cfg.vips.map(id => `<a href="tg://user?id=${id}">${id}</a>`).join("\n"), { parse_mode: "HTML" })
        : reply( "عضو ویژه‌ای نیست.");
    case "setwelcome": {
      const text = msg.text.split(/\s+/, 2)[1] ? msg.text.replace(/^\/?setwelcome(?:@\w+)?\s*/i, "") : "";
      if (!text) return reply( "استفاده: /setwelcome متن\nمی‌تونی {name} و {group} بذاری.");
      cfg.welcome_text = text;
      await saveConfig(env, chatId, cfg);
      return reply( "پیام خوش‌آمد ذخیره شد.");
    }
    case "setchannel": {
      const arg = args[0] || "";
      if (arg === "off") cfg.channel = null;
      else if (arg.startsWith("@")) {
        const me = await tg(env, "getChatMember", { chat_id: arg, user_id: env.BOT_ID });
        if (me.status !== "administrator") return reply( "اول ربات رو تو کانال ادمین کن.");
        cfg.channel = arg;
      } else return reply( "استفاده: /setchannel @اسم_کانال\nخاموش کردن: /setchannel off");
      await saveConfig(env, chatId, cfg);
      return reply( cfg.channel ? `جوین اجباری روشن شد: ${cfg.channel}` : "جوین اجباری خاموش شد.");
    }
    case "antilink":
    case "antiswear":
    case "welcome": {
      if (!["on","off"].includes(args[0])) return reply( `استفاده: /${cmd.name} on یا /${cmd.name} off`);
      cfg[cmd.name] = args[0] === "on";
      await saveConfig(env, chatId, cfg);
      const labels = { antilink: "ضد لینک", antiswear: "ضد فحش", welcome: "پیام خوش‌آمد" };
      return reply( `${labels[cmd.name]}: ${args[0]}`);
    }
    case "id": {
      const target = u || msg.from;
      if (!target) return reply("کاربر موردنظر پیدا نشد.");
      const username = target.username ? "@" + target.username : "ندارد";
      const fullName = [target.first_name, target.last_name].filter(Boolean).join(" ") || "بدون نام";
      const groupTag = cfg.tags?.[String(target.id)];
      const details = "👤 اطلاعات کاربر\\n\\n" +
        "نام: " + escapeHtml(fullName) + "\\n" +
        "آیدی عددی: <code>" + target.id + "</code>\\n" +
        "آیدی حروفی: " + escapeHtml(username) + "\\n" +
        (groupTag ? "برچسب گروه: " + escapeHtml(groupTag) + "\\n" : "") +
        "شناسه ربات: " + (target.is_bot ? "بله" : "خیر");
      try {
        const photos = await tg(env, "getUserProfilePhotos", { user_id: target.id, limit: 1 });
        const photoSizes = photos?.photos?.[0] || [];
        const photo = photoSizes[photoSizes.length - 1];
        if (photo?.file_id) {
          return tg(env, "sendPhoto", {
            chat_id: chatId, photo: photo.file_id, caption: details,
            parse_mode: "HTML",
            reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true }
          });
        }
      } catch (e) {
        console.log("id profile photo error", e?.message || String(e));
      }
      return reply(details, { parse_mode: "HTML" });
    }
    case "spin": {
      const rawCount = (cmd.args || "").trim().replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
      if (!/^\d+$/.test(rawCount)) return reply("استفاده: .spin 50\nعدد باید بین 1 تا 50 باشد.");
      const count = Number(rawCount);
      if (!Number.isSafeInteger(count) || count < 1 || count > 50) {
        return reply("تعداد ورودی باید بین 1 تا 50 باشد.");
      }
      // Rejection sampling avoids modulo bias while using Web Crypto randomness.
      const range = 0x100000000;
      const limit = Math.floor(range / count) * count;
      const buffer = new Uint32Array(1);
      let value;
      do {
        crypto.getRandomValues(buffer);
        value = buffer[0];
      } while (value >= limit);
      const winner = (value % count) + 1;
      return reply("🎲 نتیجه اسپین از بین " + count + " عدد:\n\n🏆 " + winner, {
        reply_markup: { inline_keyboard: [[{ text: "🔄 اسپین دوباره", callback_data: "spin:" + count }]] }
      });
    }
    case "ping": {
      const start = Date.now();
      await tg(env, "getMe");
      const ms = Date.now() - start;
      return reply( `🏓 پینگ ربات: ${ms} میلی‌ثانیه`, {
        reply_markup: { inline_keyboard: [[{ text: "🔄 پینگ دوباره", callback_data: "ping" }]] }
      });
    }
    case "price":
    case "dollar":
      return marketPrice(env, chatId, msg.message_id, "usdt");
    case "market":
      return marketPrice(env, chatId, msg.message_id, cmd.args);
  }
}

const MARKET_INFO = {
  usdt: { symbol: "USDTIRT", key: "usdt-rls", name: "تتر (دلار)", ticker: "USDT" },
  btc: { symbol: "BTCIRT", key: "btc-rls", name: "بیت‌کوین", ticker: "BTC" },
  eth: { symbol: "ETHIRT", key: "eth-rls", name: "اتریوم", ticker: "ETH" },
  bnb: { symbol: "BNBIRT", key: "bnb-rls", name: "بایننس کوین", ticker: "BNB" },
  xrp: { symbol: "XRPIRT", key: "xrp-rls", name: "ریپل", ticker: "XRP" },
  sol: { symbol: "SOLIRT", key: "sol-rls", name: "سولانا", ticker: "SOL" },
  trx: { symbol: "TRXIRT", key: "trx-rls", name: "ترون", ticker: "TRX" },
  doge: { symbol: "DOGEIRT", key: "doge-rls", name: "دوج‌کوین", ticker: "DOGE" },
  ton: { symbol: "TONIRT", key: "ton-rls", name: "تون", ticker: "TON" },
  ada: { symbol: "ADAIRT", key: "ada-rls", name: "کاردانو", ticker: "ADA" },
  ltc: { symbol: "LTCIRT", key: "ltc-rls", name: "لایت‌کوین", ticker: "LTC" },
};

async function sendChartPhoto(env, chatId, imageBytes, caption, messageId) {
  const form = new FormData();
  form.set("chat_id", String(chatId));
  form.set("photo", new Blob([imageBytes], { type: "image/png" }), "market-chart.png");
  form.set("caption", caption);
  form.set("reply_parameters", JSON.stringify({
    message_id: messageId,
    allow_sending_without_reply: true
  }));
  const response = await fetch(API(env.BOT_TOKEN, "sendPhoto"), {
    method: "POST",
    body: form
  });
  const result = await response.json();
  if (!result.ok) throw new Error(result.description || "Telegram sendPhoto failed");
  return result.result;
}

async function marketPrice(env, chatId, messageId, currency) {
  const info = MARKET_INFO[currency];
  if (!info) return send(env, chatId, "این ارز پشتیبانی نمی‌شود.");
  const hosts = ["https://apiv2.nobitex.ir", "https://api.nobitex.ir"];
  try {
    let stats = null;
    let history = null;
    let lastHistoryError = "No candle data";

    for (const host of hosts) {
      try {
        const response = await fetch(
          host + "/market/stats?srcCurrency=" + currency + "&dstCurrency=rls",
          { headers: { "Accept": "application/json" } }
        );
        if (!response.ok) continue;
        const body = await response.json();
        if (body?.status === "ok" && body?.stats?.[info.key]) {
          stats = body.stats[info.key];
          break;
        }
      } catch (e) {
        console.log("market stats error", currency, e?.message || String(e));
      }
    }
    if (!stats) throw new Error("Market stats unavailable for " + currency);

    const currentToman = Number(stats.latest) / 10;
    if (!Number.isFinite(currentToman) || currentToman <= 0) throw new Error("Invalid market price");

    const now = Math.floor(Date.now() / 1000);
    for (const host of hosts) {
      for (const params of [
        "resolution=60&countback=24&to=" + now,
        "resolution=60&from=" + (now - 48 * 3600) + "&to=" + now,
        "resolution=15&countback=96&to=" + now
      ]) {
        try {
          const url = host + "/market/udf/history?symbol=" + info.symbol + "&" + params;
          const response = await fetch(url, { headers: { "Accept": "application/json" } });
          if (!response.ok) {
            lastHistoryError = "OHLC HTTP " + response.status;
            continue;
          }
          const body = await response.json();
          if (body?.s === "ok" && Array.isArray(body.t) && Array.isArray(body.c) && body.t.length) {
            history = body;
            break;
          }
          lastHistoryError = body?.errmsg || body?.s || "OHLC returned no candles";
        } catch (e) {
          lastHistoryError = e?.message || "OHLC request failed";
        }
      }
      if (history) break;
    }

    const priceText = Math.round(currentToman).toLocaleString("en-US");
    const change = Number(stats.dayChange);
    let caption = "📊 " + info.name + " (" + info.ticker + ")\n\n" +
      "قیمت لحظه‌ای: " + priceText + " تومان";
    if (Number.isFinite(change)) {
      caption += "\nتغییر ۲۴ ساعت: " + (change > 0 ? "+" : "") + change.toFixed(2) + "%";
    }
    caption += "\n\nمنبع: بازار نوبیتکس";

    if (!history) {
      console.log("market chart history unavailable", currency, lastHistoryError);
      return send(env, chatId, caption + "\n\nفعلاً داده‌ی نمودار از منبع بازار دریافت نشد.", {
        reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
      });
    }

    const points = history.t.map((t, i) => ({
      t: Number(t),
      p: Number(history.c[i]) / 10
    })).filter(x => Number.isFinite(x.t) && Number.isFinite(x.p) && x.p > 0).slice(-24);
    if (points.length < 2) {
      return send(env, chatId, caption + "\n\nداده‌ی کافی برای رسم نمودار وجود ندارد.", {
        reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
      });
    }

    const candles = history.t.map((t, i) => ({
      x: Number(t) * 1000,
      o: Number(history.o?.[i]) / 10,
      h: Number(history.h?.[i]) / 10,
      l: Number(history.l?.[i]) / 10,
      c: Number(history.c?.[i]) / 10
    })).filter(x =>
      Number.isFinite(x.x) &&
      [x.o, x.h, x.l, x.c].every(v => Number.isFinite(v) && v > 0)
    ).slice(-24);

    if (candles.length < 2) {
      return send(env, chatId, caption + "\n\nداده‌ی کافی برای رسم کندل‌ها وجود ندارد.", {
        reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
      });
    }

    const isUp = Number.isFinite(change) && change >= 0;
    const chart = {
      type: "candlestick",
      data: {
        datasets: [{
          label: info.ticker + " / Toman",
          data: candles,
          color: {
            up: "#16b86a",
            down: "#ed5757",
            unchanged: "#9aa0a6"
          },
          borderColor: {
            up: "#16b86a",
            down: "#ed5757",
            unchanged: "#9aa0a6"
          },
          backgroundColor: {
            up: "#16b86a",
            down: "#ed5757",
            unchanged: "#9aa0a6"
          }
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 18, right: 24, bottom: 12, left: 18 } },
        plugins: {
          legend: { display: false },
          title: {
            display: true,
            text: info.ticker + "   " + priceText + " Toman",
            color: "#171717",
            font: { size: 31, weight: "bold" },
            padding: { top: 12, bottom: 5 }
          },
          subtitle: {
            display: true,
            text: (change > 0 ? "+" : "") + (Number.isFinite(change) ? change.toFixed(2) : "0.00") + "%   |   " + info.name + "   |   24H",
            color: isUp ? "#16a765" : "#df5555",
            font: { size: 17, weight: "bold" },
            padding: { bottom: 22 }
          }
        },
        scales: {
          x: {
            type: "timeseries",
            time: { displayFormats: { hour: "HH:mm" } },
            ticks: { maxTicksLimit: 8, color: "#8a8a8a" },
            grid: { display: false }
          },
          y: {
            position: "right",
            ticks: {
              color: "#888888",
              callback: function(value) {
                return Number(value).toLocaleString("en-US");
              }
            },
            grid: { color: "rgba(0,0,0,0.10)" }
          }
        }
      }
    };

    const chartResponse = await fetch("https://quickchart.io/chart", {
      method: "POST",
      headers: { "content-type": "application/json", "accept": "image/png" },
      body: JSON.stringify({
        chart,
        width: 1000,
        height: 620,
        format: "png",
        version: "4",
        backgroundColor: "#fffaf1",
        chartjsVersion: "4"
      })
    });
    if (!chartResponse.ok) throw new Error("Chart image service HTTP " + chartResponse.status);
    const contentType = chartResponse.headers.get("content-type") || "";
    if (!contentType.includes("image")) throw new Error("Chart service did not return an image");
    const imageBytes = await chartResponse.arrayBuffer();
    if (!imageBytes.byteLength) throw new Error("Empty chart image");
    return await sendChartPhoto(env, chatId, imageBytes, caption, messageId);
  } catch (e) {
    console.log("market price error", currency, e?.message || String(e));
    return send(env, chatId, "دریافت اطلاعات " + info.name + " فعلاً ناموفق بود. کمی بعد دوباره امتحان کن.", {
      reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
    });
  }
}

function extractTikTokUrl(text = "") {
  const match = String(text).match(/https?:\/\/(?:www\.|vm\.|vt\.|m\.)?tiktok\.com\/[^\s<>"']+/i);
  if (!match) return null;
  const clean = match[0].replace(/[),.!؟]+$/u, "");
  try {
    const url = new URL(clean);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || !(host === "tiktok.com" || host.endsWith(".tiktok.com"))) return null;
    return url.toString();
  } catch { return null; }
}

async function downloadTikTok(env, chatId, messageId, sourceUrl) {
  const progress = await send(env, chatId, "⏳ لینک تیک‌تاک دریافت شد؛ موتور yt-dlp در حال دانلود و آماده‌سازی ویدئو است...", {
    reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
  });
  try {
    if (!env.DOWNLOADER_API_URL || !env.DOWNLOADER_API_KEY) {
      throw new Error("سرویس yt-dlp هنوز پیکربندی نشده است؛ آدرس و کلید سرویس باید در Cloudflare تنظیم شوند.");
    }

    const endpoint = env.DOWNLOADER_API_URL.replace(/\/+$/, "") + "/download";
    const downloadResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "accept": "video/*",
        "authorization": "Bearer " + env.DOWNLOADER_API_KEY
      },
      body: JSON.stringify({ url: sourceUrl })
    });

    if (!downloadResponse.ok) {
      const detail = (await downloadResponse.text()).slice(0, 300);
      throw new Error("سرویس yt-dlp: HTTP " + downloadResponse.status + (detail ? " — " + detail : ""));
    }

    const contentType = downloadResponse.headers.get("content-type") || "";
    if (!contentType.startsWith("video/") && !contentType.includes("octet-stream")) {
      throw new Error("سرویس yt-dlp فایل ویدئویی معتبر برنگرداند.");
    }

    const declaredSize = Number(downloadResponse.headers.get("content-length") || 0);
    if (declaredSize > 45 * 1024 * 1024) throw new Error("حجم ویدئو بیشتر از محدودیت ۴۵ مگابایت است.");
    const bytes = await downloadResponse.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 45 * 1024 * 1024) {
      throw new Error("حجم فایل خالی یا بیشتر از ۴۵ مگابایت است.");
    }

    const upload = new FormData();
    upload.set("chat_id", String(chatId));
    upload.set("video", new Blob([bytes], { type: contentType.startsWith("video/") ? contentType : "video/mp4" }), "tiktok-video.mp4");
    upload.set("caption", "🎬 دانلود با yt-dlp\nفقط محتوایی را ذخیره یا بازنشر کن که اجازه‌اش را داری.");
    upload.set("reply_parameters", JSON.stringify({
      message_id: messageId,
      allow_sending_without_reply: true
    }));
    const sent = await fetch(API(env.BOT_TOKEN, "sendVideo"), { method: "POST", body: upload });
    const result = await sent.json();
    if (!result.ok) throw new Error(result.description || "ارسال ویدئو به تلگرام ناموفق بود.");

    try { await tg(env, "deleteMessage", { chat_id: chatId, message_id: progress.message_id }); } catch {}
    return result.result;
  } catch (e) {
    console.log("yt-dlp downloader error", e?.message || String(e));
    try {
      await tg(env, "editMessageText", {
        chat_id: chatId,
        message_id: progress.message_id,
        text: "دانلود انجام نشد: " + String(e?.message || "خطای نامشخص").slice(0, 250)
      });
    } catch {}
  }
}

async function moderate(env, ctx, msg) {
  if (!msg.from || msg.sender_chat) return;
  const chatId = msg.chat.id, user = msg.from;
  const cfg = await config(env, chatId);
  if ((cfg.vips || []).includes(user.id)) return;
  try {
    if (await isAdmin(env, chatId, user.id)) return;
  } catch { return; }

  let reason = null, markup = null;
  if (cfg.antilink !== false && hasLink(msg)) reason = "لینک ممنوعه";
  else if (cfg.antiswear !== false && hasSwear(msg.text || msg.caption || "")) reason = "فحش ممنوعه";

  if (!reason && cfg.channel) {
    try {
      const m = await tg(env, "getChatMember", { chat_id: cfg.channel, user_id: user.id });
      const joined = ["member","administrator","creator"].includes(m.status) || (m.status === "restricted" && m.is_member);
      if (!joined) {
        reason = `برای چت باید عضو کانال ${cfg.channel} باشی`;
        markup = { inline_keyboard: [[{ text: "عضویت در کانال", url: `https://t.me/${cfg.channel.replace("@","")}` }]] };
      }
    } catch { return; }
  }
  if (!reason) return;
  try {
    await tg(env, "deleteMessage", { chat_id: chatId, message_id: msg.message_id });
    await warnAndDelete(env, ctx, chatId, user, reason, markup);
  } catch (e) {
    console.log("moderation error", e.message);
  }
}

async function welcome(env, msg) {
  const cfg = await config(env, msg.chat.id);
  if (cfg.welcome === false) return;
  const members = (msg.new_chat_members || []).filter(m => !m.is_bot);
  if (!members.length) return;
  let text = escapeHtml(cfg.welcome_text || DEFAULT_WELCOME);
  text = text.replaceAll("{name}", members.map(mention).join("، "))
    .replaceAll("{group}", escapeHtml(msg.chat.title || ""));
  await send(env, msg.chat.id, text, { parse_mode: "HTML" });
}

async function processUpdate(env, ctx, update) {
  if (update.callback_query?.data?.startsWith("spin:")) {
    const q = update.callback_query;
    const count = Number(q.data.slice(5));
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "درخواست نامعتبر است." });
      return;
    }
    const range = 0x100000000;
    const limit = Math.floor(range / count) * count;
    const buffer = new Uint32Array(1);
    let value;
    do { crypto.getRandomValues(buffer); value = buffer[0]; } while (value >= limit);
    const winner = (value % count) + 1;
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: "اسپین انجام شد!" });
    return tg(env, "editMessageText", {
      chat_id: q.message.chat.id,
      message_id: q.message.message_id,
      text: "🎲 نتیجه اسپین از بین " + count + " عدد:\\n\\n🏆 " + winner,
      reply_markup: { inline_keyboard: [[{ text: "🔄 اسپین دوباره", callback_data: "spin:" + count }]] }
    });
  }
  if (update.callback_query?.data === "ping") {
    const q = update.callback_query;
    const start = Date.now();
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: `${Date.now()-start} ms` });
    return;
  }
  const msg = update.message;
  if (!msg || !["group","supergroup"].includes(msg.chat?.type)) return;
  try { await rememberGroupUser(env, msg); }
  catch (e) { console.log("remember user error", e?.message || String(e)); }
  const cmd = commandOf(msg.text || "");
  if (cmd) return handleCommand(env, ctx, msg, cmd);
  if (msg.new_chat_members) return welcome(env, msg);
  if (!msg.from || msg.sender_chat) return;
  const tiktokUrl = extractTikTokUrl(msg.text || msg.caption || "");
  if (tiktokUrl) return downloadTikTok(env, msg.chat.id, msg.message_id, tiktokUrl);
  return moderate(env, ctx, msg);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") {
      return new Response("AntiLink Cloudflare Worker is running.", { status: 200 });
    }
    if (request.method !== "POST" || url.pathname !== "/webhook") {
      return new Response("Not found", { status: 404 });
    }
    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }
    let update;
    try { update = await request.json(); }
    catch { return new Response("Bad request", { status: 400 }); }
    ctx.waitUntil(processUpdate(env, ctx, update).catch(e => console.log("update error", e.message)));
    return new Response("OK");
  },
};
