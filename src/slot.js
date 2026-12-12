import { applyCustomEmojiPayload, loadCustomEmoji } from "./emoji.js";
const BOT_API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

const JACKPOTS = { bar: 1, grape: 22, lemon: 43, "777": 64 };
const NAMES = { bar: "🩸🅰️🅱️", grape: "🍇🍇🍇", lemon: "🍋🍋🍋", "777": "7️⃣7️⃣7️⃣" };
const MEDALS = ["🥇", "🥈", "🥉"];

const ADMIN_ONLY = true;
const ANIMATION_MS = 2500;

async function tg(env, method, payload = {}) {
  payload = applyCustomEmojiPayload(method, payload);
  const res = await fetch(BOT_API(env.BOT_TOKEN, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || `Telegram API error: ${method}`);
  return data.result;
}

const send = (env, chatId, text, replyTo) =>
  tg(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
  });

const esc = (s) => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const faNum = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username || "کاربر";
const mentionById = (id, name) => String(id) === "0" ? `<b>${esc(name)}</b>` : `<a href="tg://user?id=${id}">${esc(name)}</a>`;

let tablesReady = false;
async function ensureTables(env) {
  if (tablesReady) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS slot_games (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id TEXT NOT NULL, channel_id TEXT, target TEXT NOT NULL, max_winners INTEGER NOT NULL, creator_id TEXT NOT NULL, creator_name TEXT NOT NULL, start_date INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open')"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS slot_games_open ON slot_games(chat_id,status)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS slot_processed_updates (update_id TEXT PRIMARY KEY, processed_at INTEGER NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS slot_winner_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id INTEGER NOT NULL, user_id TEXT NOT NULL, user_name TEXT NOT NULL, hit TEXT NOT NULL, place INTEGER NOT NULL, won_at INTEGER NOT NULL)"),
  ]);
  try { await env.DB.prepare("ALTER TABLE slot_games ADD COLUMN channel_id TEXT").run(); } catch {}
  tablesReady = true;
}

async function isGroupAdmin(env, chatId, userId) {
  try {
    const m = await tg(env, "getChatMember", { chat_id: chatId, user_id: userId });
    return ["administrator", "creator"].includes(m.status);
  } catch {
    return false;
  }
}

async function eligible(env, msg) {
  let row = null;
  try {
    row = await env.DB.prepare("SELECT config_json FROM group_settings WHERE chat_id=?")
      .bind(String(msg.chat.id)).first();
  } catch (error) {
    console.log("slot membership settings unavailable; allowing dice", error?.message || String(error));
    return true;
  }
  let cfg = {};
  try { cfg = JSON.parse(row?.config_json || "{}"); } catch {}
  if (!cfg.channel) return true;
  if ((cfg.vips || []).includes(msg.from.id)) return true;
  try {
    const m = await tg(env, "getChatMember", { chat_id: cfg.channel, user_id: msg.from.id });
    const joined = ["member", "administrator", "creator"].includes(m.status) || (m.status === "restricted" && m.is_member);
    if (joined) return true;
  } catch {
    return true;
  }
  return isGroupAdmin(env, msg.chat.id, msg.from.id);
}

const HELP =
  "📖 <b>راهنمای مسابقه اسلات</b>\n\n" +
  "<code>/casino 777 3</code> ← ست ۷۷۷، سه برنده\n" +
  "<code>/casino lemon 5</code> ← ست لیمو، پنج برنده\n" +
  "<code>/casino grape</code> | <code>/casino bar</code> | <code>/casino all</code>\n" +
  "<code>/casino 4</code> ← هر ست کامل، چهار برنده\n" +
  "<code>/casino stop</code> ← توقف بازی\n\n" +
  "اگه عدد ننویسی، فقط یک برنده داریم.";

async function startGame(env, msg, rest, channelHost = false, channelId = null, groupLink = null) {
  const chatId = msg.chat.id;
  const anonymousGroupAdmin = msg.sender_chat && String(msg.sender_chat.id) === String(chatId);
  if (ADMIN_ONLY && !channelHost && !anonymousGroupAdmin && !(await isGroupAdmin(env, chatId, msg.from.id))) {
    return send(env, chatId, "🔒 فقط ادمین‌ها می‌تونن مسابقه بسازن.", msg.message_id);
  }
  const parts = String(rest || "").trim().split(/\s+/).filter(Boolean);
  const arg = (parts[0] || "all").toLowerCase();
  if (arg === "stop" || arg === "توقف") {
    const game = await env.DB.prepare(
      "SELECT * FROM slot_games WHERE chat_id=? AND status='open' ORDER BY id DESC LIMIT 1"
    ).bind(String(chatId)).first();
    if (!game) return send(env, chatId, "الان مسابقه‌ی فعالی نداریم 🤷‍♂️", msg.message_id);

    const stopped = await env.DB.prepare(
      "UPDATE slot_games SET status='cancelled' WHERE id=? AND status='open'"
    ).bind(game.id).run();
    if (!Number(stopped.meta?.changes || 0)) {
      return send(env, chatId, "این مسابقه قبلاً متوقف شده.", msg.message_id);
    }

    const winners = await env.DB.prepare(
      "SELECT user_id,user_name,MIN(hit) AS hit,COUNT(*) AS wins,MIN(place) AS first_place FROM slot_winner_entries WHERE game_id=? GROUP BY user_id,user_name ORDER BY first_place"
    ).bind(game.id).all();
    const entries = winners.results || [];
    const list = entries.length
      ? entries.map((w, i) =>
          `${MEDALS[i] || "🏅"} ${mentionById(w.user_id, w.user_name)} — ${faNum(w.wins)} برد`
        ).join("\n")
      : "هنوز کسی برنده نشده است.";

    return send(env, channelId || chatId,
      `🛑 <b>مسابقه متوقف شد!</b>\n\n🏆 <b>برنده‌های ثبت‌شده (${faNum(entries.length)} نفر):</b>\n${list}\n\n👑 <b>میزبان:</b> ${mentionById(game.creator_id, game.creator_name)}`,
      channelId ? undefined : msg.message_id
    );
  }
  let target = arg;
  let countStr = parts[1];
  if (/^\d+$/.test(arg) && !(arg in JACKPOTS)) {
    target = "all";
    countStr = arg;
  }
  if (target !== "all" && !(target in JACKPOTS)) return send(env, chatId, HELP, msg.message_id);
  const requestedWinners = countStr === undefined ? 1 : Number(countStr);
  if (!Number.isSafeInteger(requestedWinners) || requestedWinners < 1) {
    return send(env, chatId, "تعداد برنده‌ها باید یک عدد صحیح بزرگ‌تر از صفر باشد.", msg.message_id);
  }
  const max = requestedWinners;
  await env.DB.prepare("UPDATE slot_games SET status='cancelled' WHERE chat_id=? AND status='open'")
    .bind(String(chatId)).run();
  await env.DB.prepare(
    "INSERT INTO slot_games(chat_id,channel_id,target,max_winners,creator_id,creator_name,start_date) VALUES(?,?,?,?,?,?,?)"
  ).bind(String(chatId), channelId ? String(channelId) : null, target, max, channelHost || anonymousGroupAdmin ? "0" : String(msg.from.id), channelHost ? "کانال متصل" : anonymousGroupAdmin ? (msg.chat.title || "ادمین ناشناس گروه") : fullName(msg.from), msg.date).run();
  const label = target === "all" ? "هر ست کامل" : `ست کامل ${NAMES[target]}`;
  const destination = channelId || chatId;
  const groupInstruction = channelId
    ? (groupLink ? `\n\n🎮 <a href="${esc(groupLink)}">ورود به گروه بازی</a>\nبرای شرکت، داخل گروه ایموجی 🎰 رو بفرست.` : `\n\n🎮 برای شرکت، داخل گروه متصل ایموجی 🎰 رو بفرست.`)
    : "\n\nایموجی 🎰 رو بفرست و شانستو امتحان کن! 🍀";
  const started = await send(env, destination,
    `✨ <b>مسابقه‌ی اسلات شروع شد!</b> ✨\n\n🎯 هدف: ${label}\n🏆 ظرفیت برنده‌ها: <b>${faNum(max)} نفر</b>\n👤 برگزارکننده: ${mentionById(channelHost || anonymousGroupAdmin ? "0" : msg.from.id, channelHost ? "کانال متصل" : anonymousGroupAdmin ? (msg.chat.title || "ادمین ناشناس گروه") : fullName(msg.from))}${groupInstruction}`
  );
  try { await tg(env, "pinChatMessage", { chat_id: destination, message_id: started.message_id, disable_notification: true }); }
  catch (error) { console.log("pin slot game failed", error?.message || String(error)); }
  return started;
}

async function handleDice(env, msg) {
  if (msg.forward_origin || msg.forward_date || msg.via_bot) return;
  const game = await env.DB.prepare(
    "SELECT * FROM slot_games WHERE chat_id=? AND status='open' ORDER BY id DESC LIMIT 1"
  ).bind(String(msg.chat.id)).first();
  if (!game || msg.date < game.start_date) return;
  const hit = Object.keys(JACKPOTS).find(
    (k) => JACKPOTS[k] === msg.dice.value && (game.target === "all" || game.target === k)
  );
  if (!hit || !(await eligible(env, msg))) return;
  const ins = await env.DB.prepare(
    "INSERT INTO slot_winner_entries(game_id,user_id,user_name,hit,place,won_at) " +
    "SELECT ?1,?2,?3,?4,(SELECT COUNT(*) FROM slot_winner_entries WHERE game_id=?1)+1,?5 " +
    "WHERE (SELECT COUNT(*) FROM slot_winner_entries WHERE game_id=?1) < " +
    "(SELECT max_winners FROM slot_games WHERE id=?1 AND status='open')"
  ).bind(game.id, String(msg.from.id), fullName(msg.from), hit, Math.floor(Date.now() / 1000)).run();
  if (!ins.meta?.changes) return;
  const row = await env.DB.prepare("SELECT place FROM slot_winner_entries WHERE game_id=? AND user_id=? ORDER BY id DESC LIMIT 1")
    .bind(game.id, String(msg.from.id)).first();
  const place = Number(row?.place || 1);
  const max = Number(game.max_winners);
  let finished = false;
  if (place >= max) {
    const done = await env.DB.prepare("UPDATE slot_games SET status='done' WHERE id=? AND status='open'")
      .bind(game.id).run();
    finished = Number(done.meta?.changes || 0) === 1;
  }
  await wait(ANIMATION_MS);
  await send(env, msg.chat.id,
    `🎉🎰 <b>جکپات!</b> 🎰🎉\n\n${MEDALS[place - 1] || "🏅"} ${mentionById(msg.from.id, fullName(msg.from))} ست کامل ${NAMES[hit]} آورد!\n✨ نفر <b>${faNum(place)}</b> از <b>${faNum(max)}</b> برنده${place < max ? `\n⏳ ${faNum(max - place)} جای خالی مونده!` : ""}`,
    msg.message_id
  );
  if (!finished) return;
  await wait(1000);
  const winners = await env.DB.prepare("SELECT user_id,user_name,COUNT(*) AS wins,MIN(place) AS first_place FROM slot_winner_entries WHERE game_id=? GROUP BY user_id,user_name ORDER BY first_place")
    .bind(game.id).all();
  const list = (winners.results || []).map((w, i) => `${MEDALS[i] || "🏅"} ${mentionById(w.user_id, w.user_name)} — ${faNum(w.wins)} برد`).join("\n");
  const resultChatId = game.channel_id || msg.chat.id;
  const finalMessage = await send(env, resultChatId,
    `🏁🎊 <b>مسابقه به پایان رسید!</b> 🎊🏁\n\nظرفیت برنده‌ها تکمیل شد و این عزیزان، ستاره‌های امشب بودن:\n\n${list}\n\n👑 برگزارکننده: ${mentionById(game.creator_id, game.creator_name)}\n\n🥳 به همه‌ی برنده‌ها تبریک می‌گیم! ممنون از همه‌ی شرکت‌کننده‌ها 💛`
  );
  try { await tg(env, "pinChatMessage", { chat_id: resultChatId, message_id: finalMessage.message_id, disable_notification: true }); }
  catch (error) { console.log("pin slot final result failed", error?.message || String(error)); }
}


export async function startChannelSlotGame(env, post, groupId, rest) {
  // Channel-post updates can arrive through a different processing path; refresh
  // the D1 registry before composing/sending the announcement so every mapped
  // fallback glyph (especially 🎰) is emitted as Telegram custom emoji HTML.
  await loadCustomEmoji(env, { force: true });
  await ensureTables(env);
  let group = { id: Number(groupId), type: "supergroup", title: "گروه متصل" };
  let groupLink = null;
  try {
    group = await tg(env, "getChat", { chat_id: groupId });
    groupLink = group.username ? `https://t.me/${group.username}` : (group.invite_link || null);
  } catch (error) {
    console.log("casino linked group lookup failed", error?.message || String(error));
  }
  if (!groupLink) {
    try { groupLink = (await tg(env, "exportChatInviteLink", { chat_id: groupId })).invite_link || null; }
    catch (error) { console.log("casino group invite link unavailable", error?.message || String(error)); }
  }
  const synthetic = {
    chat: { id: Number(groupId), type: "supergroup", title: group.title || "گروه متصل" },
    from: { id: 0, first_name: "کانال متصل" },
    date: Number(post.date || Math.floor(Date.now() / 1000)),
    text: post.text || post.caption || "",
  };
  return startGame(env, synthetic, rest, true, post.chat.id, groupLink);
}

export async function handleSlotUpdate(env, msg, updateId) {
  if (!["group", "supergroup"].includes(msg.chat?.type)) return false;
  // Telegram auto-forwards channel posts into the linked discussion group.
  // The channel_post handler starts the game in the linked group itself; never
  // process that forwarded copy as a second user command.
  if (msg.forward_origin || msg.forward_date || msg.is_automatic_forward ||
      (msg.sender_chat && String(msg.sender_chat.id) !== String(msg.chat.id))) return false;
  const anonymousGroupAdmin = msg.sender_chat && String(msg.sender_chat.id) === String(msg.chat.id);
  if ((!msg.from && !anonymousGroupAdmin) || msg.from?.is_bot) return false;
  const m = (msg.text || "").match(/^\/casino(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  const isSlotDice = msg.dice?.emoji === "🎰";
  if (m || isSlotDice) {
    await ensureTables(env);
    if (updateId !== undefined && updateId !== null) {
      const claimed = await env.DB.prepare("INSERT OR IGNORE INTO slot_processed_updates(update_id,processed_at) VALUES(?,?)")
        .bind(String(updateId), Math.floor(Date.now() / 1000)).run();
      if (Number(claimed.meta?.changes || 0) === 0) return true;
    }
  }
  if (m) {
    await startGame(env, msg, m[1]);
    return true;
  }
  if (isSlotDice) {
    await handleDice(env, msg);
    return true;
  }
  return false;
}
