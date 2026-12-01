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
const COMMANDS = new Set(["start","help","mute","unmute","lock","unlock","tag","untag","vip","unvip","viplist","setwelcome","setchannel","antilink","antiswear","welcome","ping","price","dollar","warn","warnings","resetwarn"]);
function commandOf(text = "") {
  const raw = String(text).trim().replaceAll("ي", "ی").replaceAll("ك", "ک");
  if (/^(?:قیمت\s+)?دلار$/u.test(raw)) return { name: "dollar", args: "" };
  const m = raw.match(/^(?:\/)?([a-z0-9_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  const name = m[1].toLowerCase();
  return COMMANDS.has(name) ? { name, args: (m[2] || "").trim() } : null;
}
function parseDuration(input) {
  if (!input) return 1800;
  if (/^(forever|permanent|دائمی)$/i.test(input)) return 0;
  const m = String(input).match(/^(\d+)(m|min|minute|minutes|h|hr|hour|hours|d|day|days)?$/i);
  if (!m) return null;
  const unit = (m[2] || "m").toLowerCase();
  const seconds = Number(m[1]) * (unit.startsWith("h") ? 3600 : unit.startsWith("d") ? 86400 : 60);
  return seconds >= 30 && seconds <= 366*86400 ? seconds : null;
}
function repliedUser(msg) {
  return msg.reply_to_message?.from || null;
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
  const args = cmd.args ? cmd.args.split(/\s+/) : [];
  const u = repliedUser(msg);
  const adminCommands = new Set([
    "mute","unmute","lock","unlock","tag","untag","vip","unvip","viplist",
    "warn","warnings","resetwarn","setwelcome","setchannel","antilink","antiswear","welcome"
  ]);
  if (adminCommands.has(cmd.name) && !(await requireAdmin(env, msg))) return;

  switch (cmd.name) {
    case "start":
    case "help":
      return reply(
        "mute 30m / 2h / 1d / forever · unmute (ریپلای)\nlock · unlock\ntag لقب · untag (ریپلای)\n" +
        "warn · warnings · resetwarn (همه با ریپلای)\nvip · unvip · viplist\nantilink on|off · antiswear on|off\n" +
        "welcome on|off · setwelcome متن\nsetchannel @کانال · setchannel off\nدلار · ping\nدستورها بدون / هم کار می‌کنند.");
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
      const title = cmd.args.trim();
      if (!u || !title) return reply("روی پیام کاربر ریپلای کن و بنویس: /tag لقب");
      if (msg.chat.type !== "supergroup") return reply("این قابلیت فقط در سوپرگروه‌ها کار می‌کند.");
      if ([...title].length > 16) return reply("لقب حداکثر باید ۱۶ کاراکتر باشد.");
      if (/\p{Extended_Pictographic}/u.test(title)) return reply("در لقب نمی‌توان از ایموجی استفاده کرد.");
      try {
        const botMember = await tg(env, "getChatMember", { chat_id: chatId, user_id: env.BOT_ID });
        if (botMember.status !== "administrator" || !botMember.can_promote_members) {
          return reply("برای اجرای /tag، ربات باید ادمین باشد و دسترسی «افزودن ادمین جدید» داشته باشد.");
        }
        await tg(env, "promoteChatMember", { chat_id: chatId, user_id: u.id, can_invite_users: true });
        await tg(env, "setChatAdministratorCustomTitle", { chat_id: chatId, user_id: u.id, custom_title: title });
        return reply(`لقب ${mention(u)} تنظیم شد: ${escapeHtml(title)}`, { parse_mode: "HTML" });
      } catch (e) {
        console.log("tag command error", e.message);
        return reply(`تنظیم لقب انجام نشد: ${escapeHtml(e.message)}`);
      }
    }
    case "untag":
      if (!u) return reply( "روی پیام کاربر ریپلای کن.");
      await tg(env, "promoteChatMember", { chat_id: chatId, user_id: u.id, can_invite_users: false });
      return reply( `درخواست حذف لقب ${mention(u)} انجام شد.`, { parse_mode: "HTML" });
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
      return dollar(env, chatId, msg.message_id);
  }
}

async function dollar(env, chatId, messageId) {
  try {
    const hosts = ["https://apiv2.nobitex.ir", "https://api.nobitex.ir"];
    let stats = null;
    let history = null;
    let lastError = "No market data";

    for (const host of hosts) {
      try {
        const response = await fetch(host + "/market/stats?srcCurrency=usdt&dstCurrency=rls", {
          headers: { "Accept": "application/json" }
        });
        if (!response.ok) {
          lastError = "Nobitex stats HTTP " + response.status;
          continue;
        }
        const body = await response.json();
        if (body?.status === "ok" && body?.stats?.["usdt-rls"]) {
          stats = body.stats["usdt-rls"];
          break;
        }
        lastError = "Nobitex stats payload invalid";
      } catch (e) {
        lastError = e?.message || "Nobitex stats request failed";
      }
    }

    if (!stats) throw new Error(lastError);
    const currentToman = Number(stats.latest) / 10;
    if (!Number.isFinite(currentToman) || currentToman <= 0) {
      throw new Error("Invalid USDT price");
    }

    const now = Math.floor(Date.now() / 1000);
    const from = now - 24 * 60 * 60;
    for (const host of hosts) {
      try {
        const url = host + "/market/udf/history?symbol=USDTIRT&resolution=60&from=" + from + "&to=" + now;
        const response = await fetch(url, { headers: { "Accept": "application/json" } });
        if (!response.ok) continue;
        const body = await response.json();
        if (body?.s === "ok" && Array.isArray(body.t) && Array.isArray(body.c) && body.t.length) {
          history = body;
          break;
        }
      } catch (e) {
        console.log("dollar chart history error", e?.message || String(e));
      }
    }

    const priceText = Math.round(currentToman).toLocaleString("en-US");
    const change = Number(stats.dayChange);
    let caption = "💵 قیمت دلار (تتر) در بازار نوبیتکس\n\n" +
      "قیمت لحظه‌ای: " + priceText + " تومان";
    if (Number.isFinite(change)) {
      caption += "\nتغییر ۲۴ ساعت: " + (change > 0 ? "+" : "") + change.toFixed(2) + "%";
    }
    caption += "\n\nمنبع: نوبیتکس | بازار تتر به ریال";

    if (!history) {
      return send(env, chatId, caption + "\n\nنمودار فعلاً در دسترس نیست.", {
        reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
      });
    }

    const points = history.t.map((t, i) => ({
      t: Number(t),
      p: Number(history.c[i]) / 10
    })).filter(x => Number.isFinite(x.t) && Number.isFinite(x.p) && x.p > 0).slice(-24);
    if (points.length < 2) {
      return send(env, chatId, caption + "\n\nداده کافی برای رسم نمودار وجود ندارد.", {
        reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
      });
    }

    const chart = {
      type: "line",
      data: {
        labels: points.map(x => new Date(x.t * 1000).toLocaleTimeString("en-GB", {
          timeZone: "Asia/Tehran", hour: "2-digit", minute: "2-digit"
        })),
        datasets: [{
          label: "USDT / Toman",
          data: points.map(x => Math.round(x.p)),
          borderColor: "#16a085",
          backgroundColor: "rgba(22,160,133,0.12)",
          borderWidth: 3,
          fill: true,
          tension: 0.25,
          pointRadius: 0
        }]
      },
      options: {
        plugins: {
          legend: { display: false },
          title: { display: true, text: "USDT / Toman - Last 24 Hours" }
        },
        scales: {
          x: { ticks: { maxTicksLimit: 8 } },
          y: { beginAtZero: false }
        }
      }
    };
    const chartUrl = "https://quickchart.io/chart?width=900&height=500&format=png&backgroundColor=white&c=" +
      encodeURIComponent(JSON.stringify(chart));
    try {
      return await tg(env, "sendPhoto", {
        chat_id: chatId,
        photo: chartUrl,
        caption,
        reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
      });
    } catch (e) {
      console.log("dollar chart send error", e?.message || String(e));
      return send(env, chatId, caption + "\n\nارسال نمودار ناموفق بود.", {
        reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
      });
    }
  } catch (e) {
    console.log("dollar provider error", e?.message || String(e));
    return send(env, chatId, "دریافت قیمت دلار فعلاً ناموفق بود. کمی بعد دوباره امتحان کن.", {
      reply_parameters: { message_id: messageId, allow_sending_without_reply: true }
    });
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
  if (update.callback_query?.data === "ping") {
    const q = update.callback_query;
    const start = Date.now();
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: `${Date.now()-start} ms` });
    return;
  }
  const msg = update.message;
  if (!msg || !["group","supergroup"].includes(msg.chat?.type)) return;
  const cmd = commandOf(msg.text || "");
  if (cmd) return handleCommand(env, ctx, msg, cmd);
  if (msg.new_chat_members) return welcome(env, msg);
  if (!msg.from || msg.sender_chat) return;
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
