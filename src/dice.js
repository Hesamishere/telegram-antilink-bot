import { applyCustomEmojiPayload } from "./emoji.js";
import { cancelPreviousGames } from "./game-manager.js";
const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

async function tg(env, method, payload = {}) {
  payload = applyCustomEmojiPayload(method, payload);
  const response = await fetch(API(env.BOT_TOKEN, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!data.ok) throw new Error(data.description || `Telegram API error: ${method}`);
  return data.result;
}

const esc = (value) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const fa = (value) => String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[digit]);
const nameOf = (user) => [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username || "کاربر";
const mention = (id, name) => `<a href="tg://user?id=${id}">${esc(name)}</a>`;
const now = () => Math.floor(Date.now() / 1000);

async function ensureDiceTables(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS dice_games (id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, target_id TEXT NOT NULL, target_name TEXT NOT NULL, creator_id TEXT NOT NULL, creator_name TEXT NOT NULL, rounds_total INTEGER NOT NULL, current_round INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'active', message_id INTEGER, vote TEXT, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, history_json TEXT NOT NULL DEFAULT '[]', last_roll_message_id INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)"
  ).run();
  try { await env.DB.prepare("ALTER TABLE dice_games ADD COLUMN last_roll_message_id INTEGER").run(); } catch {}
  try { await env.DB.prepare("ALTER TABLE dice_games ADD COLUMN channel_id TEXT").run(); } catch {}
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS dice_games_active ON dice_games(chat_id,status)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS group_users (chat_id TEXT NOT NULL, user_id TEXT NOT NULL, username TEXT, first_name TEXT, last_name TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(chat_id,user_id))").run();
}

function keyboard(game) {
  if (game.status !== "active") return { inline_keyboard: [] };
  const rows = [];
  if (!game.vote) rows.push([
    { text: "🟢 زوج", callback_data: `dice:${game.id}:even` },
    { text: "🔵 فرد", callback_data: `dice:${game.id}:odd` },
  ]);
  rows.push([{ text: "✖️ لغو بازی", callback_data: `dice:${game.id}:cancel` }]);
  return { inline_keyboard: rows };
}

function panelText(game, status = "") {
  const header = game.rounds_total === 1
    ? "🎲 <b>چالش زوج یا فرد</b>"
    : `🎲 <b>چالش زوج یا فرد</b>\n🔁 دور <b>${fa(game.current_round)}</b> از <b>${fa(game.rounds_total)}</b>`;
  const lines = [
    header,
    "",
    `👤 بازیکن: ${mention(game.target_id, game.target_name)}`,
    `🏆 نتیجه تا اینجا: ${fa(game.wins)} برد · ${fa(game.losses)} باخت`,
  ];
  if (status) lines.push("", status);
  else if (!game.vote) lines.push("", "رأی خودت رو قفل کن:");
  else lines.push("", `🔒 رأی قفل شد: <b>${game.vote === "even" ? "زوج" : "فرد"}</b>`, "🎲 تاس را در ریپلای مستقیم به همین پنل ارسال کن.");
  return lines.join("\n");
}

async function createDiceGame(env, msg, target, count = 1, resultChannelId = null) {
  await ensureDiceTables(env);
  if (!target?.id || target.is_bot) throw new Error("کاربر هدف معتبر نیست. روی پیام او ریپلای کن یا @username او را بنویس.");
  const creatorId = msg.from?.id ?? msg.sender_chat?.id ?? msg.chat.id;
  const creatorName = msg.from ? nameOf(msg.from) : (msg.chat.title || "کانال");
  if (msg.from && String(target.id) === String(msg.from.id)) throw new Error("برای این بازی باید کاربر دیگری را انتخاب کنی.");
  if (!Number.isInteger(count) || count < 1 || count > 50) throw new Error("تعداد دورها باید بین ۱ تا ۵۰ باشد.");
  await cancelPreviousGames(env,msg.chat.id,"تاس زوج‌وفرد");

  const active = await env.DB.prepare("SELECT id FROM dice_games WHERE chat_id=? AND status IN ('active','rolling') LIMIT 1")
    .bind(String(msg.chat.id)).first();
  if (active) throw new Error("در این گروه یا کانال هنوز یک بازی تاس فعال است. ابتدا همان بازی را تمام کنید.");

  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  const game = {
    id,
    chat_id: String(msg.chat.id),
    target_id: String(target.id),
    target_name: nameOf(target),
    creator_id: String(creatorId),
    creator_name: creatorName,
    rounds_total: count,
    current_round: 1,
    status: "active",
    vote: null,
    wins: 0,
    losses: 0,
  };
  const sent = await tg(env, "sendMessage", {
    chat_id: msg.chat.id,
    text: panelText(game),
    parse_mode: "HTML",
    reply_markup: keyboard(game),
    ...(msg.message_id ? { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } } : {}),
  });
  await env.DB.prepare(
    "INSERT INTO dice_games(id,chat_id,target_id,target_name,creator_id,creator_name,rounds_total,current_round,status,message_id,vote,wins,losses,history_json,last_roll_message_id,channel_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,1,'active',?,NULL,0,0,'[]',NULL,?,?,?)"
  ).bind(id, game.chat_id, game.target_id, game.target_name, game.creator_id, game.creator_name,
    count, Number(sent.message_id), resultChannelId ? String(resultChannelId) : null, now(), now()).run();
  try { await tg(env, "pinChatMessage", { chat_id: msg.chat.id, message_id: sent.message_id, disable_notification: true }); }
  catch (error) { console.log("pin dice game failed", error?.message || String(error)); }
  return sent;
}

export async function startDiceGame(env, msg, target, count = 1) {
  if (!["group", "supergroup"].includes(msg.chat?.type)) throw new Error("این بازی فقط در گروه قابل اجراست.");
  return createDiceGame(env, msg, target, count);
}

export async function startDiceChannelGame(env, post, linkedGroupId, rawArgs = "") {
  const args = String(rawArgs || "").trim().split(/\s+/u).filter(Boolean);
  let target = null;
  let countToken = "";
  const textMention = (post.entities || []).find((entity) => entity.type === "text_mention" && entity.user?.id);
  if (textMention) {
    target = textMention.user;
    countToken = args.length && /^[0-9۰-۹٠-٩０-９]+$/.test(args[args.length - 1]) ? args[args.length - 1] : "";
  } else {
    const username = args[0]?.match(/^@([A-Za-z0-9_]{5,32})$/)?.[1]?.toLowerCase();
    if (!username) throw new Error("استفاده: /dice @username یا /dice @username 5");
    const row = await env.DB.prepare(
      "SELECT user_id,username,first_name,last_name FROM group_users WHERE chat_id=? AND username=? ORDER BY updated_at DESC LIMIT 1"
    ).bind(String(linkedGroupId), username).first();
    if (row) target = { id: Number(row.user_id), username: row.username, first_name: row.first_name, last_name: row.last_name };
    countToken = args[1] || "";
  }
  if (!target) throw new Error("این کاربر در گروه متصل شناخته‌شده نیست. ابتدا باید حداقل یک‌بار در گروه پیام داده باشد.");
  const normalizedCount = countToken.replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[０-９]/g,d=>"０１２３４５６７８９".indexOf(d));
  const count = normalizedCount ? Number(normalizedCount) : 1;
  if (countToken && !/^[0-9]+$/.test(normalizedCount)) throw new Error("تعداد دورها باید یک عدد بین ۱ تا ۵۰ باشد.");
  const groupChat = await tg(env, "getChat", { chat_id: linkedGroupId });
  if (!["group", "supergroup"].includes(groupChat.type)) throw new Error("گروه متصل معتبر نیست.");
  const groupPost = {
    ...post,
    chat: { ...groupChat, id: linkedGroupId },
    message_id: null,
    sender_chat: post.sender_chat || { id: post.chat.id, title: post.chat.title, type: "channel" },
  };
  return createDiceGame(env, groupPost, target, count, post.chat.id);
}

async function editPanel(env, game, text = panelText(game)) {
  return tg(env, "editMessageText", {
    chat_id: game.chat_id,
    message_id: Number(game.message_id),
    text,
    parse_mode: "HTML",
    reply_markup: keyboard(game),
  });
}


export async function handleDiceMessage(env, msg) {
  const replyId = Number(msg.reply_to_message?.message_id || 0);
  if (!replyId || msg.dice?.emoji !== "🎲" || !msg.from || msg.from.is_bot) return false;
  await ensureDiceTables(env);
  const game = await env.DB.prepare("SELECT * FROM dice_games WHERE chat_id=? AND message_id=? AND status IN ('active','rolling') LIMIT 1").bind(String(msg.chat.id), replyId).first();
  if (!game) return false;
  if (String(msg.from.id) !== String(game.target_id)) return true;
  if (game.status !== "active") return true;
  if (!game.vote) {
    await tg(env, "sendMessage", { chat_id: msg.chat.id, text: "اول رأی زوج یا فردت رو در پنل انتخاب کن.", reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } });
    return true;
  }
  const claim = await env.DB.prepare("UPDATE dice_games SET status='rolling',last_roll_message_id=?,updated_at=? WHERE id=? AND status='active' AND vote=? AND current_round=? AND (last_roll_message_id IS NULL OR last_roll_message_id<>?)")
    .bind(Number(msg.message_id), now(), game.id, game.vote, Number(game.current_round), Number(msg.message_id)).run();
  if (Number(claim.meta?.changes || 0) !== 1) return true;
  const value = Number(msg.dice.value || 0);
  if (value < 1 || value > 6) {
    await env.DB.prepare("UPDATE dice_games SET status='active',updated_at=? WHERE id=? AND status='rolling'").bind(now(), game.id).run();
    return true;
  }
  const parity = value % 2 === 0 ? "even" : "odd";
  const won = parity === game.vote;
  const wins = Number(game.wins) + (won ? 1 : 0);
  const losses = Number(game.losses) + (won ? 0 : 1);
  let history = [];
  try { history = JSON.parse(game.history_json || "[]"); } catch {}
  history.push({ round: Number(game.current_round), vote: game.vote, value, won });
  const final = Number(game.current_round) >= Number(game.rounds_total);
  const next = { ...game, current_round: final ? Number(game.current_round) : Number(game.current_round) + 1, vote: null, wins, losses, status: final ? "done" : "active", history_json: JSON.stringify(history) };
  await env.DB.prepare("UPDATE dice_games SET current_round=?,status=?,vote=NULL,wins=?,losses=?,history_json=?,updated_at=? WHERE id=? AND status='rolling' AND current_round=?")
    .bind(next.current_round, next.status, wins, losses, next.history_json, now(), game.id, Number(game.current_round)).run();
  const outcome = won ? "🏆 <b>این دور رو بردی!</b>" : "❌ <b>این دور رو باختی!</b>";
  const resultLine = "🎲 عدد تاس: <b>" + fa(value) + "</b> · " + (parity === "even" ? "زوج" : "فرد") + "\nرأی تو: <b>" + (game.vote === "even" ? "زوج" : "فرد") + "</b>\n" + outcome;
  if (final) {
    const summary = wins > losses ? "🏆 <b>نتیجه نهایی: برنده شدی!</b>" : losses > wins ? "❌ <b>نتیجه نهایی: بازنده شدی!</b>" : "🤝 <b>نتیجه نهایی: مساوی!</b>";
    const details = history.map(item => "دور " + fa(item.round) + ": " + fa(item.value) + " · " + (item.vote === "even" ? "زوج" : "فرد") + " · " + (item.won ? "برد" : "باخت")).join("\n");
    const text = ["🏁 <b>بازی تاس به پایان رسید</b>", "", mention(game.target_id, game.target_name), resultLine, "", "📊 برد: <b>" + fa(wins) + "</b> · باخت: <b>" + fa(losses) + "</b>", summary, "", "<b>جزئیات دورها:</b>", details].join("\n");
    await tg(env, "editMessageText", { chat_id: game.chat_id, message_id: Number(game.message_id), text, parse_mode: "HTML", reply_markup: { inline_keyboard: [] } });
    try { await tg(env, "pinChatMessage", { chat_id: game.chat_id, message_id: Number(game.message_id), disable_notification: true }); }
    catch (error) { console.log("pin dice final result failed", error?.message || String(error)); }
    if (game.channel_id) {
      try {
        const published = await tg(env, "sendMessage", { chat_id: game.channel_id, text, parse_mode: "HTML" });
        try { await tg(env, "pinChatMessage", { chat_id: game.channel_id, message_id: published.message_id, disable_notification: true }); }
        catch (error) { console.log("pin dice channel result failed", error?.message || String(error)); }
      } catch (error) { console.log("dice channel result publish error", error?.message || String(error)); }
    }
  } else {
    const text = [panelText(next, resultLine), "", "━━━━━━━━━━━━", "برای دور بعدی، دوباره رأی بده و تاس را در ریپلای به همین پنل بفرست."].join("\n");
    await editPanel(env, next, text);
  }
  return true;
}

export async function handleDiceCallback(env, query) {
  const parts = String(query.data || "").split(":");
  const id = parts[1];
  const action = parts[2];
  await ensureDiceTables(env);
  const game = await env.DB.prepare("SELECT * FROM dice_games WHERE id=?").bind(id).first();
  const answer = async (text, alert = false) => tg(env, "answerCallbackQuery", {
    callback_query_id: query.id, text, ...(alert ? { show_alert: true } : {}),
  });

  if (!game || String(game.chat_id) !== String(query.message?.chat?.id) ||
      Number(game.message_id) !== Number(query.message?.message_id)) {
    await answer("این پنل بازی معتبر نیست یا منقضی شده است.", true);
    return true;
  }
  if (action === "cancel") {
    let allowed = String(query.from.id) === String(game.creator_id);
    if (!allowed) {
      try {
        const member = await tg(env, "getChatMember", { chat_id: game.chat_id, user_id: query.from.id });
        allowed = ["administrator", "creator"].includes(member.status);
      } catch {}
    }
    if (!allowed) { await answer("فقط سازنده بازی یا ادمین گروه می‌تواند بازی را لغو کند.", true); return true; }
    const changed = await env.DB.prepare("UPDATE dice_games SET status='cancelled',updated_at=? WHERE id=? AND status IN ('active','rolling')")
      .bind(now(), id).run();
    if (Number(changed.meta?.changes || 0) !== 1) { await answer("این بازی قبلاً تمام یا لغو شده است."); return true; }
    await answer("بازی لغو شد.");
    await tg(env, "editMessageText", { chat_id: game.chat_id, message_id: Number(game.message_id),
      text: "✖️ <b>این بازی توسط میزبان یا ادمین لغو شد.</b>", parse_mode: "HTML", reply_markup: { inline_keyboard: [] } });
    return true;
  }

  if (String(query.from.id) !== String(game.target_id)) {
    await answer("فقط بازیکن انتخاب‌شده می‌تواند رأی بدهد یا تاس بیندازد.", true);
    return true;
  }
  if (game.status !== "active") {
    await answer("این بازی به پایان رسیده است.");
    return true;
  }

  if (action === "even" || action === "odd") {
    if (game.vote) {
      await answer("رأی این دور قبلاً قفل شده و قابل تغییر نیست.", true);
      return true;
    }
    const claim = await env.DB.prepare(
      "UPDATE dice_games SET vote=?,updated_at=? WHERE id=? AND status='active' AND vote IS NULL AND current_round=?"
    ).bind(action, now(), id, Number(game.current_round)).run();
    if (Number(claim.meta?.changes || 0) !== 1) {
      await answer("رأی این دور قبلاً ثبت شده است.", true);
      return true;
    }
    const updated = { ...game, vote: action };
    await answer("رأی قفل شد. حالا تاس بنداز 🎲");
    await editPanel(env, updated);
    return true;
  }

  if (action === "roll") {
    if (!game.vote) {
      await answer("اول رأی زوج یا فردت رو ثبت کن.", true);
      return true;
    }
    const claim = await env.DB.prepare(
      "UPDATE dice_games SET status='rolling',updated_at=? WHERE id=? AND status='active' AND vote=? AND current_round=?"
    ).bind(now(), id, game.vote, Number(game.current_round)).run();
    if (Number(claim.meta?.changes || 0) !== 1) {
      await answer("این دور در حال پردازش است یا قبلاً انجام شده.", true);
      return true;
    }
    await answer("تاس انداخته شد!");
    let dice;
    try {
      dice = await tg(env, "sendDice", {
        chat_id: game.chat_id,
        emoji: "🎲",
        reply_parameters: { message_id: Number(game.message_id), allow_sending_without_reply: true },
      });
    } catch (error) {
      await env.DB.prepare("UPDATE dice_games SET status='active',updated_at=? WHERE id=? AND status='rolling'")
        .bind(now(), id).run();
      throw error;
    }
    const value = Number(dice?.dice?.value || 0);
    if (value < 1 || value > 6) throw new Error("Telegram returned an invalid dice value.");
    const parity = value % 2 === 0 ? "even" : "odd";
    const won = parity === game.vote;
    const wins = Number(game.wins) + (won ? 1 : 0);
    const losses = Number(game.losses) + (won ? 0 : 1);
    let history = [];
    try { history = JSON.parse(game.history_json || "[]"); } catch {}
    history.push({ round: Number(game.current_round), vote: game.vote, value, won });
    const final = Number(game.current_round) >= Number(game.rounds_total);
    const next = {
      ...game,
      current_round: final ? Number(game.current_round) : Number(game.current_round) + 1,
      vote: null,
      wins,
      losses,
      status: final ? "done" : "active",
      history_json: JSON.stringify(history),
    };
    await env.DB.prepare(
      "UPDATE dice_games SET current_round=?,status=?,vote=NULL,wins=?,losses=?,history_json=?,updated_at=? WHERE id=? AND status='rolling' AND current_round=?"
    ).bind(next.current_round, next.status, wins, losses, next.history_json, now(), id, Number(game.current_round)).run();

    const outcome = won ? "🏆 <b>این دور رو بردی!</b>" : "❌ <b>این دور رو باختی!</b>";
    const resultLine = `🎲 عدد تاس: <b>${fa(value)}</b> · ${parity === "even" ? "زوج" : "فرد"}\nرأی تو: <b>${game.vote === "even" ? "زوج" : "فرد"}</b>\n${outcome}`;
    if (final) {
      const summary = wins > losses ? "🏆 <b>نتیجه نهایی: برنده شدی!</b>" :
        losses > wins ? "❌ <b>نتیجه نهایی: بازنده شدی!</b>" : "🤝 <b>نتیجه نهایی: مساوی!</b>";
      const details = history.map((item) =>
        `دور ${fa(item.round)}: ${fa(item.value)} · ${item.vote === "even" ? "زوج" : "فرد"} · ${item.won ? "برد" : "باخت"}`
      ).join("\n");
      const text = [
        "🏁 <b>بازی تاس به پایان رسید</b>",
        "",
        mention(game.target_id, game.target_name),
        resultLine,
        "",
        `📊 برد: <b>${fa(wins)}</b> · باخت: <b>${fa(losses)}</b>`,
        summary,
        "",
        "<b>جزئیات دورها:</b>",
        details,
      ].join("\n");
      await tg(env, "editMessageText", {
        chat_id: game.chat_id, message_id: Number(game.message_id), text,
        parse_mode: "HTML", reply_markup: { inline_keyboard: [] },
      });
      if (game.channel_id) {
        try { await tg(env, "sendMessage", { chat_id: game.channel_id, text, parse_mode: "HTML" }); }
        catch (error) { console.log("dice channel result publish error", error?.message || String(error)); }
      }
    } else {
      const text = [
        panelText(next, resultLine),
        "",
        "━━━━━━━━━━━━",
        "برای دور بعدی، رأی جدیدت رو انتخاب کن:",
      ].join("\n");
      await editPanel(env, next, text);
    }
    return true;
  }

  await answer("دکمه نامعتبر است.", true);
  return true;
}
