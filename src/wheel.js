import { cancelPreviousGames } from "./game-manager.js";
import { applyCustomEmojiPayload } from "./emoji.js";
const BOT_API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

async function telegram(env, method, payload = {}) {
  payload = applyCustomEmojiPayload(method, payload);
  const response = await fetch(BOT_API(env.BOT_TOKEN, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!result.ok) throw new Error(result.description || "Telegram API error");
  return result.result;
}

async function ensureWheelTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS wheel_sessions (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      creator_id TEXT NOT NULL,
      creator_name TEXT NOT NULL,
      participants_json TEXT NOT NULL DEFAULT '[]',
      equal_points INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'open',
      winner_index INTEGER,
      winner_name TEXT,
      announcement_message_id INTEGER,
      created_at INTEGER NOT NULL,
      spun_at INTEGER
    )
  `).run();
  try { await env.DB.prepare("ALTER TABLE wheel_sessions ADD COLUMN announcement_message_id INTEGER").run(); } catch {}
}

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function base64Url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function makeLaunchLink(env, sessionId, apiOrigin) {
  const me = await telegram(env, "getMe");
  const payload = base64Url(JSON.stringify({ s: sessionId, a: apiOrigin }));
  return `https://t.me/${me.username}?startapp=${payload}`;
}

export async function createChannelWheelSession(env, chatId, apiOrigin) {
  await ensureWheelTable(env);
  const id = crypto.randomUUID().replaceAll("-", "");
  const now = Math.floor(Date.now() / 1000);
  // The first channel admin who opens the Mini App claims creator access.
  await env.DB.prepare(
    "INSERT INTO wheel_sessions(id,chat_id,creator_id,creator_name,participants_json,equal_points,status,created_at) VALUES(?,?,'0','در انتظار انتخاب ادمین','[]',1,'open',?)"
  ).bind(id, String(chatId), now).run();

  const link = await makeLaunchLink(env, id, apiOrigin);
  const title = await telegram(env, "getChat", { chat_id: chatId }).then(c => c.title || "کانال").catch(() => "کانال");
  const keyboard = { inline_keyboard: [[{ text: "🎡 باز کردن گردونه", url: link }]] };
  const announcement = await telegram(env, "sendMessage", {
    chat_id: chatId,
    text: "🎡 <b>گردونه جدید ساخته شد!</b>\n\nکانال: <b>" + escapeHtml(title) + "</b>\nاولین ادمینی که گردونه را باز کند، مدیر آن می‌شود و می‌تواند شرکت‌کننده‌ها را تنظیم و گردونه را بچرخاند.",
    parse_mode: "HTML",
    reply_markup: keyboard
  });
  try { await telegram(env, "pinChatMessage", { chat_id: chatId, message_id: announcement.message_id, disable_notification: true }); }
  catch (error) { console.log("pin channel wheel failed", error?.message || String(error)); }
  await env.DB.prepare("UPDATE wheel_sessions SET announcement_message_id=? WHERE id=?")
    .bind(announcement.message_id, id).run();
  return { id, link };
}

export async function createWheelSession(env, chatId, creator, apiOrigin, privateChatId = null) {
  await cancelPreviousGames(env,chatId,"گردونه");
  await ensureWheelTable(env);
  if (!creator?.id) throw new Error("⚠️ شناسهٔ سازندهٔ گردونه مشخص نیست.");
  const id = crypto.randomUUID().replaceAll("-", "");
  const creatorName = [creator.first_name, creator.last_name].filter(Boolean).join(" ") || "سازنده";
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    "INSERT INTO wheel_sessions(id,chat_id,creator_id,creator_name,participants_json,equal_points,status,created_at) VALUES(?,?,?,?,?,1,'open',?)"
  ).bind(id, String(chatId), String(creator.id), creatorName, "[]", now).run();

  const link = await makeLaunchLink(env, id, apiOrigin);
  const title = await telegram(env, "getChat", { chat_id: chatId }).then(c => c.title || "گروه").catch(() => "گروه");
  const keyboard = { inline_keyboard: [[{ text: "🎡 باز کردن گردونه", url: link }]] };
  const groupText = "🎡 <b>گردونه جدید ساخته شد!</b>\n\nسازنده: " +
    escapeHtml(creatorName) + "\nشرکت‌کننده‌ها و Pointها را در گردونه تنظیم کنید.\n\nفقط سازنده این گردونه می‌تواند آن را ویرایش یا بچرخاند.";
  const announcement = await telegram(env, "sendMessage", {
    chat_id: chatId, text: groupText, parse_mode: "HTML", reply_markup: keyboard
  });
  try { await telegram(env, "pinChatMessage", { chat_id: chatId, message_id: announcement.message_id, disable_notification: true }); }
  catch (error) { console.log("pin wheel start failed", error?.message || String(error)); }
  await env.DB.prepare("UPDATE wheel_sessions SET announcement_message_id=? WHERE id=?")
    .bind(announcement.message_id, id).run();

  if (privateChatId && String(privateChatId) !== String(chatId)) {
    await telegram(env, "sendMessage", {
      chat_id: privateChatId,
      text: "✅ گردونه برای «" + escapeHtml(title) + "» ساخته شد. از اینجا می‌توانی شرکت‌کننده‌ها را تنظیم کنی و گردونه را بچرخانی.",
      parse_mode: "HTML", reply_markup: keyboard
    }).catch(() => {});
  } else if (String(chatId) !== String(creator.id)) {
    await telegram(env, "sendMessage", {
      chat_id: creator.id,
      text: "🎡 گردونهٔ گروه «" + escapeHtml(title) + "» آماده است. برای مدیریت و چرخاندن آن از دکمهٔ زیر استفاده کن.",
      parse_mode: "HTML", reply_markup: keyboard
    }).catch(() => {});
  }
  return { id, link };
}

export async function createWheelChannelPicker(env, msg) {
  const rows = await env.DB.prepare(
    "SELECT chat_id,title,username FROM known_groups WHERE type='channel' AND bot_status='administrator' ORDER BY updated_at DESC LIMIT 100"
  ).all();
  const buttons = [];
  for (const row of rows.results || []) {
    try {
      const botMember = await telegram(env, "getChatMember", {
        chat_id: row.chat_id, user_id: (await telegram(env, "getMe")).id
      });
      if (botMember.status !== "administrator" || botMember.can_post_messages === false) continue;
      const member = await telegram(env, "getChatMember", { chat_id: row.chat_id, user_id: msg.from.id });
      if (!["administrator", "creator"].includes(member.status)) continue;
      let title = row.title || row.username || "کانال";
      try {
        const chat = await telegram(env, "getChat", { chat_id: row.chat_id });
        title = chat.title || chat.username || title;
      } catch {}
      buttons.push([{ text: "📣 " + title, callback_data: "wheel:channel:" + row.chat_id }]);
    } catch {}
  }
  if (!buttons.length) {
    return telegram(env, "sendMessage", {
      chat_id: msg.chat.id,
      text: "📭 کانالی پیدا نشد که هم تو ادمینش باشی و هم ربات مجوز انتشار پیام داشته باشد. ربات را به‌عنوان ادمین کانال اضافه کن و دوباره تلاش کن."
    });
  }
  buttons.push([{ text: "✖️ انصراف", callback_data: "wheel:cancel" }]);
  return telegram(env, "sendMessage", {
    chat_id: msg.chat.id,
    text: "📣 گردونه را در کدام کانال بسازم؟",
    reply_markup: { inline_keyboard: buttons }
  });
}

export async function createWheelPicker(env, msg) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS group_users (chat_id TEXT NOT NULL, user_id TEXT NOT NULL, username TEXT, first_name TEXT, last_name TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(chat_id,user_id))").run();
  const userId = String(msg.from.id);
  const rows = await env.DB.prepare(
    "SELECT DISTINCT chat_id FROM group_users WHERE user_id=? ORDER BY chat_id DESC LIMIT 50"
  ).bind(userId).all();
  const buttons = [];
  for (const row of rows.results || []) {
    try {
      const member = await telegram(env, "getChatMember", { chat_id: row.chat_id, user_id: msg.from.id });
      if (!["administrator", "creator"].includes(member.status)) continue;
      const chat = await telegram(env, "getChat", { chat_id: row.chat_id });
      buttons.push([{ text: "🎡 " + (chat.title || "گروه"), callback_data: "wheel:group:" + row.chat_id }]);
    } catch {}
  }
  if (!buttons.length) {
    return telegram(env, "sendMessage", {
      chat_id: msg.chat.id,
      text: "📭 گروهی پیدا نشد که در آن ادمین باشی و ربات فعالیتت را ثبت کرده باشد. یک‌بار در گروه موردنظر پیام بفرست و دوباره دستور /spin را اجرا کن."
    });
  }
  buttons.push([{ text: "✖️ انصراف", callback_data: "wheel:cancel" }]);
  return telegram(env, "sendMessage", {
    chat_id: msg.chat.id,
    text: "🎡 گردونه را برای کدام گروه بسازم؟",
    reply_markup: { inline_keyboard: buttons }
  });
}

async function verifyInitData(initData, botToken) {
  if (!initData || !botToken) throw new Error("احراز هویت تلگرام در دسترس نیست.");
  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  const authDate = Number(params.get("auth_date") || 0);
  const now = Math.floor(Date.now() / 1000);
  if (!receivedHash || !authDate || authDate > now + 60 || now - authDate > 86400) {
    throw new Error("اطلاعات ورود تلگرام نامعتبر یا منقضی شده است.");
  }
  const checkString = [...params.entries()]
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => key + "=" + value)
    .join("\n");

  const encoder = new TextEncoder();
  const webAppKey = await crypto.subtle.importKey(
    "raw", encoder.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const secret = await crypto.subtle.sign("HMAC", webAppKey, encoder.encode(botToken));
  const signingKey = await crypto.subtle.importKey(
    "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const digest = await crypto.subtle.sign("HMAC", signingKey, encoder.encode(checkString));
  const actualHash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
  if (actualHash !== receivedHash) throw new Error("اعتبار ورود تلگرام تأیید نشد.");

  const userValue = params.get("user");
  if (!userValue) throw new Error("اطلاعات کاربر تلگرام وجود ندارد.");
  return JSON.parse(userValue);
}

function corsHeaders(origin) {
  const allowed = "https://hesamishere.github.io";
  return {
    "access-control-allow-origin": origin === allowed ? allowed : allowed,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, X-Telegram-Init-Data",
    "vary": "Origin"
  };
}

function jsonResponse(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...corsHeaders(origin) }
  });
}

function randomBelow(max) {
  const bits = max.toString(2).length;
  const byteLength = Math.ceil(bits / 8);
  const buffer = new Uint8Array(byteLength);
  const excessBits = byteLength * 8 - bits;
  let value;
  do {
    crypto.getRandomValues(buffer);
    if (excessBits) buffer[0] &= 0xff >>> excessBits;
    value = 0n;
    for (const byte of buffer) value = (value << 8n) | BigInt(byte);
  } while (value >= max);
  return value;
}

async function getWheel(env, id, user) {
  const row = await env.DB.prepare("SELECT * FROM wheel_sessions WHERE id=?").bind(id).first();
  if (!row) return null;
  let participants = [];
  try { participants = JSON.parse(row.participants_json || "[]"); } catch {}
  return {
    id: row.id,
    chatId: row.chat_id,
    creatorId: row.creator_id,
    creatorName: row.creator_name,
    participants,
    equalPoints: Number(row.equal_points) !== 0,
    status: row.status,
    winnerIndex: row.winner_index,
    winnerName: row.winner_name,
    isCreator: String(user.id) === String(row.creator_id)
  };
}

export async function handleWheelApi(request, env) {
  const origin = request.headers.get("Origin") || "";
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  try {
    await ensureWheelTable(env);
    const url = new URL(request.url);
    const initData = request.headers.get("X-Telegram-Init-Data") || "";
    const user = await verifyInitData(initData, env.BOT_TOKEN);

    if (request.method === "GET" && url.pathname === "/api/wheel/session") {
      const id = (url.searchParams.get("id") || "").replace(/[^a-f0-9]/gi, "").slice(0, 40);
      if (!id) return jsonResponse({ error: "شناسه گردونه نامعتبر است." }, 400, origin);
      let row = await env.DB.prepare("SELECT chat_id,creator_id,creator_name,status FROM wheel_sessions WHERE id=?").bind(id).first();
      if (!row) return jsonResponse({ error: "گردونه پیدا نشد." }, 404, origin);
      if (String(row.creator_id) === "0") {
        let member;
        try {
          member = await telegram(env, "getChatMember", { chat_id: row.chat_id, user_id: user.id });
        } catch {
          return jsonResponse({ error: "برای مدیریت این گردونه باید ادمین کانال باشی." }, 403, origin);
        }
        if (!["administrator", "creator"].includes(member.status)) {
          return jsonResponse({ error: "فقط ادمین‌های کانال می‌توانند مدیریت گردونه را بر عهده بگیرند." }, 403, origin);
        }
        const creatorName = [user.first_name, user.last_name].filter(Boolean).join(" ") || "ادمین کانال";
        await env.DB.prepare("UPDATE wheel_sessions SET creator_id=?,creator_name=? WHERE id=? AND creator_id='0' AND status='open'")
          .bind(String(user.id), creatorName, id).run();
        row = await env.DB.prepare("SELECT chat_id,creator_id,creator_name,status FROM wheel_sessions WHERE id=?").bind(id).first();
      }
      const wheel = await getWheel(env, id, user);
      if (!wheel) return jsonResponse({ error: "گردونه پیدا نشد." }, 404, origin);
      return jsonResponse({ wheel }, 200, origin);
    }

    if (request.method === "POST" && url.pathname === "/api/wheel/save") {
      const body = await request.json();
      const id = String(body.id || "").replace(/[^a-f0-9]/gi, "").slice(0, 40);
      const row = await env.DB.prepare("SELECT creator_id,status FROM wheel_sessions WHERE id=?").bind(id).first();
      if (!row) return jsonResponse({ error: "گردونه پیدا نشد." }, 404, origin);
      if (String(row.creator_id) !== String(user.id)) return jsonResponse({ error: "فقط سازنده گردونه اجازه ویرایش دارد." }, 403, origin);
      if (row.status !== "open") return jsonResponse({ error: "این گردونه قبلاً چرخانده شده است." }, 409, origin);

      const raw = Array.isArray(body.participants) ? body.participants : [];
      const participants = raw.map(item => {
        const name = String(item?.name || "").trim();
        const weight = Number(item?.weight);
        if (!name) throw new Error("نام شرکت‌کننده‌ها نباید خالی باشد.");
        if (!Number.isSafeInteger(weight) || weight < 1) throw new Error("پوینت هر نفر باید عدد صحیح مثبت باشد.");
        return { name, weight };
      });
      const equalPoints = body.equalPoints !== false;
      const saved = await env.DB.prepare(
        "UPDATE wheel_sessions SET participants_json=?,equal_points=? WHERE id=? AND creator_id=? AND status='open'"
      ).bind(JSON.stringify(participants), equalPoints ? 1 : 0, id, String(user.id)).run();
      if (!saved.meta || saved.meta.changes !== 1) return jsonResponse({ error: "وضعیت گردونه تغییر کرده؛ صفحه را تازه‌سازی کن." }, 409, origin);
      return jsonResponse({ ok: true }, 200, origin);
    }

    if (request.method === "POST" && url.pathname === "/api/wheel/spin") {
      const body = await request.json();
      const id = String(body.id || "").replace(/[^a-f0-9]/gi, "").slice(0, 40);
      const row = await env.DB.prepare("SELECT * FROM wheel_sessions WHERE id=?").bind(id).first();
      if (!row) return jsonResponse({ error: "گردونه پیدا نشد." }, 404, origin);
      if (String(row.creator_id) !== String(user.id)) return jsonResponse({ error: "فقط سازنده گردونه می‌تواند آن را بچرخاند." }, 403, origin);
      if (row.status !== "open") return jsonResponse({ error: "این گردونه قبلاً چرخانده شده است." }, 409, origin);

      let participants = [];
      try { participants = JSON.parse(row.participants_json || "[]"); } catch {}
      if (participants.length < 2) return jsonResponse({ error: "برای چرخاندن گردونه حداقل دو نفر لازم است." }, 400, origin);
      const equalPoints = Number(row.equal_points) !== 0;
      const weights = participants.map(p => BigInt(equalPoints ? 1 : p.weight));
      const total = weights.reduce((sum, weight) => sum + weight, 0n);
      let pick = randomBelow(total);
      let winnerIndex = 0;
      for (let i = 0; i < participants.length; i++) {
        pick -= weights[i];
        if (pick < 0n) { winnerIndex = i; break; }
      }
      const winnerName = participants[winnerIndex].name;
      const update = await env.DB.prepare(
        "UPDATE wheel_sessions SET status='spun',winner_index=?,winner_name=?,spun_at=? WHERE id=? AND creator_id=? AND status='open'"
      ).bind(winnerIndex, winnerName, Math.floor(Date.now() / 1000), id, String(user.id)).run();
      if (!update.meta || update.meta.changes !== 1) return jsonResponse({ error: "این گردونه هم‌زمان توسط سازنده چرخانده شده است." }, 409, origin);

      const safeName = escapeHtml(winnerName);
      const appLink = await makeLaunchLink(env, id, new URL(request.url).origin);
      const resultText = "🏆 <b>نتیجه گردونه</b>\n\nبرنده: <b>" + safeName + "</b>\n\n🎡 برای مشاهده نتیجه:";
      const keyboard = { inline_keyboard: [[{ text: "مشاهده گردونه", url: appLink }]] };
      const resultMessage = await telegram(env, "sendMessage", {
        chat_id: row.chat_id, text: resultText, parse_mode: "HTML", reply_markup: keyboard
      });
      try { await telegram(env, "pinChatMessage", { chat_id: row.chat_id, message_id: resultMessage.message_id, disable_notification: true }); }
      catch (error) { console.log("pin wheel final result failed", error?.message || String(error)); }
      return jsonResponse({ ok: true, winnerIndex, winnerName }, 200, origin);
    }

    return jsonResponse({ error: "مسیر پیدا نشد." }, 404, origin);
  } catch (error) {
    return jsonResponse({ error: String(error?.message || "خطای سرور").slice(0, 220) }, 400, origin);
  }
}

export async function handleWheelCallback(env, update, apiOrigin) {
  const query = update.callback_query;
  const data = String(query?.data || "");
  if (!data.startsWith("wheel:")) return false;
  await telegram(env, "answerCallbackQuery", { callback_query_id: query.id });
  if (data === "wheel:target:group") {
    await telegram(env, "editMessageText", {
      chat_id: query.message.chat.id, message_id: query.message.message_id,
      text: "🎡 گروه موردنظر را انتخاب کن:"
    });
    await createWheelPicker(env, { chat: query.message.chat, from: query.from });
    return true;
  }
  if (data === "wheel:target:channel") {
    await telegram(env, "editMessageText", {
      chat_id: query.message.chat.id, message_id: query.message.message_id,
      text: "🔎 در حال بررسی کانال‌های در دسترس..."
    });
    await createWheelChannelPicker(env, { chat: query.message.chat, from: query.from });
    return true;
  }
  if (data === "wheel:cancel") {
    await telegram(env, "editMessageText", {
      chat_id: query.message.chat.id, message_id: query.message.message_id, text: "❌ ساخت گردونه لغو شد."
    });
    return true;
  }
  if (data.startsWith("wheel:channel:")) {
    const chatId = data.slice("wheel:channel:".length);
    try {
      const member = await telegram(env, "getChatMember", { chat_id: chatId, user_id: query.from.id });
      if (!["administrator", "creator"].includes(member.status)) {
        await telegram(env, "sendMessage", { chat_id: query.message.chat.id, text: "🔒 فقط مدیر همان کانال می‌تواند گردونه بسازد." });
        return true;
      }
      const botMember = await telegram(env, "getChatMember", { chat_id: chatId, user_id: (await telegram(env, "getMe")).id });
      if (botMember.status !== "administrator" || botMember.can_post_messages === false) {
        await telegram(env, "sendMessage", { chat_id: query.message.chat.id, text: "🔒 ربات باید ادمین کانال و دارای مجوز انتشار پیام باشد." });
        return true;
      }
      await createWheelSession(env, chatId, query.from, apiOrigin, query.message.chat.id);
      await telegram(env, "editMessageText", {
        chat_id: query.message.chat.id, message_id: query.message.message_id,
        text: "✅ گردونهٔ کانال ساخته شد و پیوند مدیریت آن برایت ارسال شد."
      });
    } catch (error) {
      await telegram(env, "sendMessage", {
        chat_id: query.message.chat.id, text: "❌ ساخت گردونه در کانال ناموفق بود: " + escapeHtml(error?.message || "خطای نامشخص")
      });
    }
    return true;
  }
  if (data.startsWith("wheel:group:")) {
    const chatId = data.slice("wheel:group:".length);
    try {
      const member = await telegram(env, "getChatMember", { chat_id: chatId, user_id: query.from.id });
      if (!["administrator", "creator"].includes(member.status)) {
        await telegram(env, "sendMessage", { chat_id: query.message.chat.id, text: "🔒 فقط مدیر همان گروه می‌تواند گردونه بسازد." });
        return true;
      }
      await createWheelSession(env, chatId, query.from, apiOrigin, query.message.chat.id);
      await telegram(env, "editMessageText", {
        chat_id: query.message.chat.id, message_id: query.message.message_id, text: "✅ گردونه ساخته شد و پیوند مدیریت آن برایت ارسال شد."
      });
    } catch (error) {
      await telegram(env, "sendMessage", {
        chat_id: query.message.chat.id, text: "❌ ساخت گردونه ناموفق بود: " + escapeHtml(error?.message || "خطای نامشخص")
      });
    }
    return true;
  }
  return true;
}
