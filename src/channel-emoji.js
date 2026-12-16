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
  if (!keys.length || !text) return entities;
  const pattern = new RegExp(keys.map(glyph =>
    [...glyph].map(char => char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\uFE0F?").join("")
  ).join("|"), "gu");
  for (const match of text.matchAll(pattern)) {
    const offset = match.index;
    const length = match[0].length;
    if (occupied.some(([start,end]) => offset < end && offset + length > start)) continue;
    const normalized = match[0].replaceAll("\uFE0F", "");
    const emojiId = registry[normalized];
    if (emojiId) entities.push({ type: "custom_emoji", offset, length, custom_emoji_id: String(emojiId) });
  }
  return entities.sort((a,b) => Number(a.offset)-Number(b.offset) || Number(a.length)-Number(b.length));
}

export async function processPremiumEmojiChannelPost(env, post) {
  if (!post?.chat?.id || !post.message_id) return false;
  await ensureTable(env);
  const selected = await env.DB.prepare("SELECT 1 AS enabled FROM premium_emoji_channels WHERE channel_id=?")
    .bind(String(post.chat.id)).first();
  if (!selected) return false;

  const field = typeof post.text === "string" ? "text" : typeof post.caption === "string" ? "caption" : null;
  if (!field) return false;
  const value = post[field];
  if (!value) return false;

  await loadCustomEmoji(env);
  const registry = getDatabaseCustomEmojiRegistry();
  const entityField = field === "text" ? "entities" : "caption_entities";
  const originalEntities = post[entityField] || [];
  const entities = buildReplacementEntities(value, originalEntities, registry);
  const originalCustomCount = originalEntities.filter(entity => entity.type === "custom_emoji").length;
  const nextCustomCount = entities.filter(entity => entity.type === "custom_emoji").length;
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
