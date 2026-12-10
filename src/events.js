import { applyCustomEmojiPayload } from "./emoji.js";
const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;
async function tg(env, method, payload = {}) {
  payload = applyCustomEmojiPayload(method, payload);
  const res = await fetch(API(env.BOT_TOKEN, method), {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || `Telegram API error: ${method}`);
  return data.result;
}
const SUDO_ID = "6560363545";
const TZ = env => env.TIMEZONE || "Asia/Tehran";
const localParts = (date, zone) => Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date).map(p=>[p.type,p.value]));
const dateKey = (y,m,d) => `${y}-${m}-${d}`;
const dayNumber = value => Math.floor(Date.parse(value+"T00:00:00Z")/86400000);
const normalizeDigits = s => String(s||"").replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d));
async function ensureEventTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS countdown_events (id TEXT PRIMARY KEY,title TEXT NOT NULL,event_date TEXT NOT NULL,event_time TEXT NOT NULL,last_announced_on TEXT)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS countdown_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS countdown_prompts (user_id TEXT PRIMARY KEY,chat_id TEXT NOT NULL,prompt_message_id TEXT NOT NULL,action TEXT NOT NULL,created_at INTEGER NOT NULL)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS countdown_drafts (user_id TEXT PRIMARY KEY,chat_id TEXT NOT NULL,title TEXT,event_date TEXT)").run();
}
async function getChannel(env) { const r=await env.DB.prepare("SELECT value FROM countdown_settings WHERE key='channel_id'").first(); return r?.value||null; }
async function setChannel(env,value) { await env.DB.prepare("INSERT INTO countdown_settings(key,value) VALUES('channel_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(value).run(); }
async function getEvents(env) { const r=await env.DB.prepare("SELECT id,title,event_date,event_time FROM countdown_events ORDER BY event_date,event_time").all(); return r.results||[]; }
function daysLeft(date,today) { return dayNumber(date)-dayNumber(today); }
async function showPanel(env,chatId,messageId=null) {
  await ensureEventTables(env);
  const events=await getEvents(env),channel=await getChannel(env),p=localParts(new Date(),TZ(env)),today=dateKey(p.year,p.month,p.day);
  const lines=["📅 <b>مرکز مدیریت روزشمار</b>","","📣 کانال مقصد: "+(channel||"تنظیم نشده"),"🕘 ساعت اعلان: ۰۰:۰۰ · "+TZ(env),"📌 تعداد ایونت‌ها: "+events.length,"","<b>ایونت‌های آینده</b>"];
  const upcoming=events.filter(e=>daysLeft(e.event_date,today)>=0);
  if(!upcoming.length) lines.push("فعلاً ایونت آینده‌ای ثبت نشده است.");
  for(const e of upcoming.slice(0,8)) lines.push("",`• <b>${e.title}</b>\n  ${e.event_date} · ${e.event_time} · ${daysLeft(e.event_date,today)} روز مانده`);
  if(events.length>8) lines.push("",`و ${events.length-8} ایونت دیگر…`);
  const keyboard=[
    [{text:"➕ ثبت ایونت",callback_data:"ev:add"},{text:"📋 فهرست ایونت‌ها",callback_data:"ev:list"}],
    [{text:"📣 تنظیم کانال",callback_data:"ev:channel"},{text:"📨 تست ارسال",callback_data:"ev:test"}],
    [{text:"🗑 مدیریت حذف",callback_data:"ev:delete"},{text:"🔄 بروزرسانی",callback_data:"ev:refresh"}],
    [{text:"❔ راهنما",callback_data:"ev:help"},{text:"✖️ بستن",callback_data:"ev:close"}]
  ];
  const payload={chat_id:chatId,text:lines.join("\n"),parse_mode:"HTML",reply_markup:{inline_keyboard:keyboard}};
  if(messageId) return tg(env,"editMessageText",{...payload,message_id:messageId});
  return tg(env,"sendMessage",payload);
}
async function askReply(env,q,action,text) {
  const chatId=q.message.chat.id,userId=String(q.from.id);
  const prompt=await tg(env,"sendMessage",{chat_id:chatId,text,reply_markup:{force_reply:true,selective:true,input_field_placeholder:"پاسخ را در Reply همین پیام بفرست"}});
  await env.DB.prepare("INSERT INTO countdown_prompts(user_id,chat_id,prompt_message_id,action,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET chat_id=excluded.chat_id,prompt_message_id=excluded.prompt_message_id,action=excluded.action,created_at=excluded.created_at")
    .bind(userId,String(chatId),String(prompt.message_id),action,Math.floor(Date.now()/1000)).run();
  await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"پیام راهنما ارسال شد؛ پاسخ را حتماً در Reply آن بفرست."});
}
async function createUserPrompt(env,chatId,userId,action,text) {
  const prompt=await tg(env,"sendMessage",{chat_id:chatId,text,reply_markup:{force_reply:true,selective:true,input_field_placeholder:"پاسخ را در Reply همین پیام بفرست"}});
  await env.DB.prepare("INSERT INTO countdown_prompts(user_id,chat_id,prompt_message_id,action,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET chat_id=excluded.chat_id,prompt_message_id=excluded.prompt_message_id,action=excluded.action,created_at=excluded.created_at")
    .bind(String(userId),String(chatId),String(prompt.message_id),action,Math.floor(Date.now()/1000)).run();
}
async function deleteList(env,q) {
  const events=await getEvents(env);
  const rows=events.map(e=>[{text:`🗑 ${e.title.slice(0,35)} · ${e.event_date}`,callback_data:"ev:del:"+e.id}]);
  rows.push([{text:"⬅️ بازگشت به پنل",callback_data:"ev:refresh"}]);
  await tg(env,"editMessageText",{chat_id:q.message.chat.id,message_id:q.message.message_id,text:events.length?"برای حذف، روی ایونت موردنظر بزن:":"ایونتی برای حذف وجود ندارد.",reply_markup:{inline_keyboard:rows}});
}
export async function handleEventCommand(env,msg,cmd) {
  if(msg.chat?.type!=="private" || cmd.name!=="events") return false;
  if(String(msg.from?.id)!==SUDO_ID) { await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"⛔ پنل روزشمار فقط برای سودو فعال است."}); return true; }
  await showPanel(env,msg.chat.id); return true;
}
export async function handleEventMessage(env,msg) {
  if(msg.chat?.type!=="private" || !msg.from || msg.from.is_bot || !msg.reply_to_message || !msg.text) return false;
  await ensureEventTables(env);
  const userId=String(msg.from.id),chatId=String(msg.chat.id);
  const prompt=await env.DB.prepare("SELECT * FROM countdown_prompts WHERE user_id=? AND chat_id=? AND prompt_message_id=?").bind(userId,chatId,String(msg.reply_to_message.message_id)).first();
  if(!prompt || userId!==SUDO_ID) return false;
  const input=normalizeDigits(msg.text.trim());
  const reply=async text=>tg(env,"sendMessage",{chat_id:msg.chat.id,text,reply_parameters:{message_id:msg.message_id,allow_sending_without_reply:true}});
  const askNext=async(action,text)=>createUserPrompt(env,msg.chat.id,msg.from.id,action,text);
  try {
    if(prompt.action==="channel") {
      if(!/^(@[A-Za-z0-9_]{5,}|-100\d+)$/.test(input)) { await reply("❌ آیدی کانال معتبر نیست. نمونه: @my_channel یا -1001234567890"); return true; }
      await setChannel(env,input); await reply("✅ کانال روزشمار ذخیره شد.");
    } else if(prompt.action==="add_title") {
      if(!input || input.length>100) { await reply("❌ عنوان نباید خالی یا بیشتر از ۱۰۰ نویسه باشد."); return true; }
      await env.DB.prepare("INSERT INTO countdown_drafts(user_id,chat_id,title,event_date) VALUES(?,?,?,NULL) ON CONFLICT(user_id) DO UPDATE SET chat_id=excluded.chat_id,title=excluded.title,event_date=NULL").bind(userId,chatId,input).run();
      await askNext("add_date","📅 مرحله ۲ از ۳ — تاریخ ایونت\n\nتاریخ را به شکل YYYY-MM-DD بفرست.\nمثال: 2026-12-31\n\nپاسخ را در Reply همین پیام بفرست.");
      await reply("✅ عنوان دریافت شد. حالا تاریخ را در Reply پیام جدید ربات بفرست."); return true;
    } else if(prompt.action==="add_date") {
      const dateMatch=input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      if(!dateMatch) { await reply("❌ تاریخ معتبر نیست. نمونه: 2027-6-22 یا 2027-06-22"); return true; }
      const year=Number(dateMatch[1]),month=Number(dateMatch[2]),day=Number(dateMatch[3]);
      const parsedDate=new Date(Date.UTC(year,month-1,day));
      if(parsedDate.getUTCFullYear()!==year || parsedDate.getUTCMonth()!==month-1 || parsedDate.getUTCDate()!==day) { await reply("❌ این تاریخ وجود ندارد. نمونه: 2027-6-22"); return true; }
      const normalizedDate=dateKey(String(year).padStart(4,"0"),String(month).padStart(2,"0"),String(day).padStart(2,"0"));
      const p=localParts(new Date(),TZ(env)),today=dateKey(p.year,p.month,p.day);
      if(dayNumber(normalizedDate)<=dayNumber(today)) { await reply("❌ تاریخ باید در آینده باشد."); return true; }
      await env.DB.prepare("UPDATE countdown_drafts SET event_date=? WHERE user_id=? AND chat_id=?").bind(normalizedDate,userId,chatId).run();
      await askNext("add_time","⏰ مرحله ۳ از ۳ — ساعت ایونت\n\nساعت را به شکل HH:mm و قالب ۲۴ ساعته بفرست.\nمثال: 18:30\n\nپاسخ را در Reply همین پیام بفرست.");
      await reply("✅ تاریخ دریافت شد. حالا ساعت را در Reply پیام جدید ربات بفرست."); return true;
    } else if(prompt.action==="add_time") {
      if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(input)) { await reply("❌ ساعت معتبر نیست. نمونه درست: 18:30"); return true; }
      const draft=await env.DB.prepare("SELECT title,event_date FROM countdown_drafts WHERE user_id=? AND chat_id=?").bind(userId,chatId).first();
      if(!draft?.title || !draft?.event_date) throw new Error("اطلاعات مراحل قبلی پیدا نشد؛ ثبت ایونت را دوباره شروع کن.");
      const id=String(Date.now());
      await env.DB.prepare("INSERT INTO countdown_events(id,title,event_date,event_time,last_announced_on) VALUES(?,?,?,?,NULL)").bind(id,draft.title,draft.event_date,input).run();
      await env.DB.prepare("DELETE FROM countdown_drafts WHERE user_id=?").bind(userId).run();
      await reply("✅ ایونت با موفقیت ثبت شد.\n📌 "+draft.title+"\n📅 "+draft.event_date+"\n⏰ "+input);
    } else return false;
    await env.DB.prepare("DELETE FROM countdown_prompts WHERE user_id=?").bind(userId).run();
    return true;
  } catch(err) { await reply("❌ عملیات انجام نشد: "+String(err.message||err).slice(0,200)); return true; }
}
export async function handleEventCallback(env,q) {
  if(!String(q?.data||"").startsWith("ev:")) return false;
  if(String(q.from?.id)!==SUDO_ID) { await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"فقط سودو به پنل روزشمار دسترسی دارد.",show_alert:true}); return true; }
  await ensureEventTables(env);
  const [_,action,id]=q.data.split(":");
  try {
    if(action==="refresh") { await showPanel(env,q.message.chat.id,q.message.message_id); await tg(env,"answerCallbackQuery",{callback_query_id:q.id}); }
    else if(action==="add") await askReply(env,q,"add_title","➕ ثبت ایونت جدید — مرحله ۱ از ۳\n\nعنوان ایونت را بفرست.\nمثال: تعطیلات تابستون\n\nپاسخ را در Reply همین پیام بفرست.");
    else if(action==="channel") await askReply(env,q,"channel","📣 تنظیم کانال روزشمار\n\nآیدی کانال را بفرست؛ مثلاً @my_channel یا -1001234567890\n\nپاسخ را در Reply همین پیام بفرست.");
    else if(action==="list") {
      const events=await getEvents(env);
      const text=events.length?events.map((e,i)=>`${i+1}. ${e.title}\n   ${e.event_date} · ${e.event_time} · ID: ${e.id}`).join("\n\n"):"هیچ ایونتی ثبت نشده است.";
      await tg(env,"sendMessage",{chat_id:q.message.chat.id,text});
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id});
    } else if(action==="delete") { await deleteList(env,q); await tg(env,"answerCallbackQuery",{callback_query_id:q.id}); }
    else if(action==="del"&&id) {
      await env.DB.prepare("DELETE FROM countdown_events WHERE id=?").bind(id).run();
      await deleteList(env,q);
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"ایونت حذف شد."});
    } else if(action==="test") {
      const channel=await getChannel(env); if(!channel) throw new Error("ابتدا کانال مقصد را تنظیم کن.");
      await tg(env,"sendMessage",{chat_id:channel,text:"✅ پیام تستی روزشمار\n\nاتصال ربات به کانال با موفقیت انجام شد."});
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"پیام تست ارسال شد."});
    } else if(action==="help") {
      await tg(env,"sendMessage",{chat_id:q.message.chat.id,text:"📘 راهنمای پنل روزشمار\n\nتمام عملیات از طریق دکمه‌ها انجام می‌شود. برای ثبت ایونت یا تنظیم کانال، متن را فقط در Reply پیام راهنمای ربات بفرست. اعلان‌ها هر روز ساعت ۰۰:۰۰ به وقت "+TZ(env)+" ارسال می‌شوند. ربات باید در کانال ادمین و دارای مجوز ارسال پیام باشد."});
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id});
    } else if(action==="close") {
      await tg(env,"editMessageText",{chat_id:q.message.chat.id,message_id:q.message.message_id,text:"پنل روزشمار بسته شد."});
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id});
    } else await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"درخواست نامعتبر است.",show_alert:true});
  } catch(e) { await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:String(e.message||e).slice(0,180),show_alert:true}); }
  return true;
}
export async function runEventCountdown(env) {
  await ensureEventTables(env);
  const p=localParts(new Date(),TZ(env));
  if(p.hour!=="00" || p.minute!=="00") return;

  const today=dateKey(p.year,p.month,p.day);
  const channel=await getChannel(env);
  if(!channel) return;

  const rows=await env.DB.prepare(
    "SELECT id,title,event_date,last_announced_on FROM countdown_events WHERE event_date>=?"
  ).bind(today).all();

  for(const e of rows.results||[]) {
    if(e.last_announced_on===today) continue;
    const left=daysLeft(e.event_date,today);
    const message=`${left} روز تا «${e.title}»`;
    try {
      await tg(env,"sendMessage",{chat_id:channel,text:message});
      await env.DB.prepare("UPDATE countdown_events SET last_announced_on=? WHERE id=?").bind(today,e.id).run();
    } catch(err) {
      console.log("event countdown send error",err?.message||String(err));
    }
  }
}
