import { loadCustomEmoji, getDatabaseCustomEmojiRegistry } from "./emoji.js";

const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;
let tableReady = false;

async function tg(env, method, payload = {}) {
  const response = await fetch(API(env.BOT_TOKEN, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!data.ok) throw new Error(data.description || `Telegram API error: ${method}`);
  return data.result;
}

async function ensureTable(env) {
  if (tableReady) return;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS premium_emoji_channels (channel_id TEXT PRIMARY KEY, title TEXT NOT NULL, username TEXT, added_by TEXT NOT NULL, created_at INTEGER NOT NULL)"
  ).run();
  tableReady = true;
}

export async function addPremiumEmojiChannel(env, chat) {
  await ensureTable(env);
  await env.DB.prepare(
    "INSERT INTO premium_emoji_channels(channel_id,title,username,added_by,created_at) VALUES(?,?,?,?,?) " +
    "ON CONFLICT(channel_id) DO UPDATE SET title=excluded.title,username=excluded.username,added_by=excluded.added_by"
  ).bind(String(chat.id), String(chat.title || chat.username || chat.id), chat.username || null, "sudo", Math.floor(Date.now()/1000)).run();
}

export async function removePremiumEmojiChannel(env, channelId) {
  await ensureTable(env);
  const result = await env.DB.prepare("DELETE FROM premium_emoji_channels WHERE channel_id=?").bind(String(channelId)).run();
  return Number(result.meta?.changes || 0) > 0;
}

export async function listPremiumEmojiChannels(env) {
  await ensureTable(env);
  const result = await env.DB.prepare("SELECT channel_id,title,username FROM premium_emoji_channels ORDER BY title COLLATE NOCASE").all();
  return result.results || [];
}

function buildReplacementEntities(text, existingEntities, registry) {
  const entities = Array.isArray(existingEntities) ? [...existingEntities] : [];
  const occupied = entities.filter(entity => entity.type === "custom_emoji")
    .map(entity => [Number(entity.offset), Number(entity.offset) + Number(entity.length)]);
  const keys = Object.keys(registry).sort((a,b) => b.length-a.length);
  const matches = [];
  if (!keys.length || !text) return { entities, matches, keyCount: keys.length };
  const pattern = new RegExp(keys.map(glyph =>
    [...glyph].map(char => char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\uFE0F?").join("")
  ).join("|"), "gu");
  for (const match of text.matchAll(pattern)) {
    const offset = match.index;
    const length = match[0].length;
    const normalized = match[0].replaceAll("\uFE0F", "");
    const emojiId = registry[normalized];
    const overlaps = occupied.some(([start,end]) => offset < end && offset + length > start);
    matches.push({ glyph: normalized, foundId: !!emojiId, overlaps });
    if (overlaps) continue;
    if (emojiId) entities.push({ type: "custom_emoji", offset, length, custom_emoji_id: String(emojiId) });
  }
  return {
    entities: entities.sort((a,b) => Number(a.offset)-Number(b.offset) || Number(a.length)-Number(b.length)),
    matches,
    keyCount: keys.length,
  };
}

export async function processPremiumEmojiChannelPost(env, post) {
  if (!post?.chat?.id || !post.message_id) return false;
  await ensureTable(env);
  const selected = await env.DB.prepare("SELECT 1 AS enabled FROM premium_emoji_channels WHERE channel_id=?")
    .bind(String(post.chat.id)).first();
  if (!selected) {
    console.log("premium emoji channel skipped: channel not selected", String(post.chat.id));
    return false;
  }

  const field = typeof post.text === "string" ? "text" : typeof post.caption === "string" ? "caption" : null;
  if (!field) {
    console.log("premium emoji channel skipped: no text or caption", String(post.chat.id), post.message_id);
    return false;
  }
  const value = post[field];
  if (!value) return false;

  // Channel posts may arrive in a different Worker isolate with a stale emoji cache.
  // Force a fresh D1 read so newly registered premium emoji mappings are available.
  await loadCustomEmoji(env, { force: true });
  const registry = getDatabaseCustomEmojiRegistry();
  const entityField = field === "text" ? "entities" : "caption_entities";
  const originalEntities = post[entityField] || [];
  const result = buildReplacementEntities(value, originalEntities, registry);
  const entities = result.entities;
  const originalCustomCount = originalEntities.filter(entity => entity.type === "custom_emoji").length;
  const nextCustomCount = entities.filter(entity => entity.type === "custom_emoji").length;
  console.log("premium emoji channel match check", {
    chat_id: String(post.chat.id),
    message_id: post.message_id,
    field,
    registry_count: result.keyCount,
    matches: result.matches,
    original_custom_entities: originalCustomCount,
    resulting_custom_entities: nextCustomCount,
  });
  if (nextCustomCount <= originalCustomCount) return false;

  const method = field === "text" ? "editMessageText" : "editMessageCaption";
  const payload = {
    chat_id: post.chat.id,
    message_id: post.message_id,
    [field]: value,
    [entityField]: entities,
  };
  if (field === "caption") payload.show_caption_above_media = !!post.show_caption_above_media;
  try {
    await tg(env, method, payload);
    console.log("premium emoji channel edit succeeded", String(post.chat.id), post.message_id, {
      method,
      custom_entities: nextCustomCount - originalCustomCount,
    });
    return true;
  } catch (error) {
    // Telegram may report "message is not modified" for a post already processed.
    if (!/message is not modified/i.test(error?.message || "")) {
      console.log("premium emoji channel edit failed", post.chat.id, post.message_id, error?.message || String(error));
    }
    return false;
  }
}

export async function handlePremiumEmojiChannelCommand(env, msg, isSudo) {
  if (!isSudo || msg?.chat?.type !== "private" || !msg.from) return false;
  const text = String(msg.text || "").trim();
  const match = text.match(/^\/(emoji-channel-add|emoji-channel-remove|emoji-channels)(?:@\w+)?(?:\s+([\s\S]+))?$/i);
  if (!match) return false;
  const action = match[1].toLowerCase();
  const arg = (match[2] || "").trim();
  try {
    if (action === "emoji-channels") {
      const rows = await listPremiumEmojiChannels(env);
      const body = rows.length
        ? "📣 <b>کانال‌های فعال جایگزینی ایموجی</b>\\n\\n" + rows.map((row,index) =>
            `${index+1}. ${String(row.title).replace(/[&<>"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]))} · <code>${row.channel_id}</code>`
          ).join("\\n")
        : "📣 <b>کانال‌های فعال جایگزینی ایموجی</b>\\n\\nهنوز کانالی انتخاب نشده است.";
      await tg(env,"sendMessage",{chat_id:msg.chat.id,text:body,parse_mode:"HTML"});
      return true;
    }
    if (!arg) {
      await tg(env,"sendMessage",{chat_id:msg.chat.id,text:action === "emoji-channel-add"
        ? "شناسه یا آیدی عمومی کانال را وارد کن.\\nمثال: /emoji-channel-add @mychannel"
        : "شناسه یا آیدی عمومی کانال را وارد کن.\\nمثال: /emoji-channel-remove @mychannel"});
      return true;
    }
    const chat = await tg(env,"getChat",{chat_id:arg});
    if (chat.type !== "channel") {
      await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"این شناسه مربوط به کانال نیست."});
      return true;
    }
    if (action === "emoji-channel-add") {
      const me = await tg(env,"getMe");
      const member = await tg(env,"getChatMember",{chat_id:chat.id,user_id:me.id});
      if (member.status !== "administrator" && member.status !== "creator") {
        await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"اول ربات را در کانال ادمین کن."});
        return true;
      }
      if (member.can_edit_messages === false) {
        await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"ربات دسترسی ویرایش پیام‌های کانال را ندارد."});
        return true;
      }
      await addPremiumEmojiChannel(env,chat);
      await tg(env,"sendMessage",{chat_id:msg.chat.id,text:`✅ کانال «${chat.title || chat.username || chat.id}» به فهرست جایگزینی ایموجی اضافه شد.`});
    } else {
      const removed = await removePremiumEmojiChannel(env,chat.id);
      await tg(env,"sendMessage",{chat_id:msg.chat.id,text:removed ? "✅ کانال از فهرست حذف شد." : "این کانال در فهرست فعال نبود."});
    }
  } catch (error) {
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"❌ انجام عملیات ناموفق بود: " + String(error?.message || error).slice(0,350)});
  }
  return true;
}


async function renderPremiumEmojiChannelPanel(env, chatId, messageId) {
  const rows = await listPremiumEmojiChannels(env);
  const keyboard = [
    [{ text: "➕ افزودن کانال", callback_data: "sudo:emoji-channel:add" }],
    [{ text: "🔄 بروزرسانی", callback_data: "sudo:emoji-channel:panel" }],
    [{ text: "⬅️ بازگشت به پنل مدیریت", callback_data: "menu:admin" }]
  ];
  const body = "💎 <b>جایگزینی ایموجی پرمیوم در کانال‌ها</b>\n\n" +
    "فقط کانال‌هایی پردازش می‌شوند که از این بخش اضافه کنی.\n" +
    "برای افزودن، دکمه زیر را بزن و سپس آیدی کانال را در پاسخ به پیام ربات بفرست.\n\n" +
    "📌 تعداد کانال‌های فعال: <b>" + rows.length + "</b>";
  return tg(env,"editMessageText",{chat_id:chatId,message_id:messageId,text:body,parse_mode:"HTML",reply_markup:{inline_keyboard:keyboard}});
}

async function ensureChannelInputTable(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS premium_emoji_channel_pending (user_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, prompt_message_id INTEGER)").run();
  try {
    await env.DB.prepare("ALTER TABLE premium_emoji_channel_pending ADD COLUMN prompt_message_id INTEGER").run();
  } catch (error) {
    if (!/duplicate column/i.test(String(error?.message || error))) throw error;
  }
}

export async function handlePremiumEmojiChannelCallback(env, q, isSudo) {
  const data = String(q.data || "");
  if (!data.startsWith("sudo:emoji-channel:")) return false;
  if (!isSudo) {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"این بخش فقط برای Sudo است.",show_alert:true});
    return true;
  }
  const chatId=q.message?.chat?.id, messageId=q.message?.message_id;
  if (!chatId || !messageId) return true;
  try {
    if (data === "sudo:emoji-channel:add") {
      await ensureChannelInputTable(env);
      const prompt = await tg(env,"sendMessage",{
        chat_id:chatId,
        text:"➕ <b>افزودن کانال</b>\n\nآیدی عمومی یا شناسه عددی کانال را در پاسخ به همین پیام بفرست.\nمثال: <code>@mychannel</code>\n\nربات باید در کانال ادمین و دارای دسترسی ویرایش پیام‌ها باشد.\nبرای لغو، روی پیام پاسخ بده و <code>/cancel</code> بفرست.",
        parse_mode:"HTML",
        reply_parameters:{message_id:messageId,allow_sending_without_reply:true},
        reply_markup:{force_reply:true,selective:true,input_field_placeholder:"@channel یا -100..."}
      });
      await env.DB.prepare("INSERT OR REPLACE INTO premium_emoji_channel_pending(user_id,created_at,prompt_message_id) VALUES(?,?,?)")
        .bind(String(q.from.id),Math.floor(Date.now()/1000),Number(prompt.message_id)).run();
    } else if (data === "sudo:emoji-channel:cancel") {
      await env.DB.prepare("DELETE FROM premium_emoji_channel_pending WHERE user_id=?").bind(String(q.from.id)).run();
      await renderPremiumEmojiChannelPanel(env,chatId,messageId);
    } else if (data === "sudo:emoji-channel:panel") {
      await renderPremiumEmojiChannelPanel(env,chatId,messageId);
    } else if (data.startsWith("sudo:emoji-channel:remove:")) {
      const id=data.slice("sudo:emoji-channel:remove:".length);
      const removed=await removePremiumEmojiChannel(env,id);
      await renderPremiumEmojiChannelPanel(env,chatId,messageId);
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:removed?"کانال حذف شد.":"کانال در فهرست نبود."});
      return true;
    }
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id});
  } catch(error) {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"خطا: "+String(error?.message||error).slice(0,180),show_alert:true});
  }
  return true;
}

export async function handlePremiumEmojiChannelPanelMessage(env, msg, isSudo) {
  if (!isSudo || msg?.chat?.type !== "private" || !msg.from || !msg.text || !msg.reply_to_message) return false;
  await ensureChannelInputTable(env);
  const pending=await env.DB.prepare("SELECT prompt_message_id FROM premium_emoji_channel_pending WHERE user_id=?")
    .bind(String(msg.from.id)).first();
  if (!pending || String(msg.reply_to_message.message_id) !== String(pending.prompt_message_id)) return false;
  const arg=String(msg.text).trim();
  if (/^\/cancel(?:@\w+)?$/i.test(arg)) {
    await env.DB.prepare("DELETE FROM premium_emoji_channel_pending WHERE user_id=?").bind(String(msg.from.id)).run();
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"افزودن کانال لغو شد."});
    return true;
  }
  if (!arg || arg.startsWith("/")) {
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"آیدی کانال معتبر نیست. آیدی را در پاسخ به پیام درخواست بفرست."});
    return true;
  }
  try {
    const chat=await tg(env,"getChat",{chat_id:arg});
    if (chat.type !== "channel") throw new Error("این شناسه مربوط به کانال نیست.");
    const me=await tg(env,"getMe");
    const member=await tg(env,"getChatMember",{chat_id:chat.id,user_id:me.id});
    if (member.status !== "administrator" && member.status !== "creator") throw new Error("ربات هنوز در این کانال ادمین نیست.");
    if (member.can_edit_messages === false) throw new Error("ربات دسترسی ویرایش پیام‌های کانال را ندارد.");
    await addPremiumEmojiChannel(env,chat);
    await env.DB.prepare("DELETE FROM premium_emoji_channel_pending WHERE user_id=?").bind(String(msg.from.id)).run();
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"✅ کانال «"+String(chat.title||chat.username||chat.id).replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]))+"» اضافه شد."});
  } catch(error) {
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"❌ "+String(error?.message||error).slice(0,350)+"\n\nآیدی درست را دوباره در پاسخ به همان پیام بفرست."});
  }
  return true;
}
