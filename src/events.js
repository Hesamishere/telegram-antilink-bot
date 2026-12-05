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

const TZ = env => env.TIMEZONE || "Asia/Tehran";
const localParts = (date, zone) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.map(p => [p.type, p.value]));
};
const dateKey = (y, m, d) => `${y}-${m}-${d}`;
const dayNumber = value => Math.floor(Date.parse(value + "T00:00:00Z") / 86400000);
const daysLeft = (event, today) => dayNumber(event.date) - dayNumber(today);
const safe = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

async function ensureEventTables(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS countdown_events (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, event_date TEXT NOT NULL,
    event_time TEXT NOT NULL, last_announced_on TEXT
  )`).run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS countdown_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
}

async function getChannel(env) {
  const row = await env.DB.prepare("SELECT value FROM countdown_settings WHERE key='channel_id'").first();
  return row?.value || null;
}
async function setChannel(env, channel) {
  await env.DB.prepare("INSERT INTO countdown_settings(key,value) VALUES('channel_id',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(channel).run();
}

function eventLine(event, today) {
  const left = daysLeft(event, today);
  const status = left > 0 ? `${left} روز مانده` : left === 0 ? "امروز شروع می‌شود" : "ایونت گذشته است";
  return `📌 ${event.title}\n📅 تاریخ: ${event.event_date}\n⏰ ساعت: ${event.event_time}\n⏳ وضعیت: ${status}`;
}

async function showPanel(env, chatId, messageId = null) {
  await ensureEventTables(env);
  const rows = await env.DB.prepare("SELECT id,title,event_date,event_time FROM countdown_events ORDER BY event_date,event_time").all();
  const channel = await getChannel(env);
  const zone = TZ(env);
  const p = localParts(new Date(), zone);
  const today = dateKey(p.year,p.month,p.day);
  const lines = ["📅 پنل مدیریت روزشمار ایونت", "", `🌐 منطقه زمانی: ${zone}`, `📣 کانال: ${channel || "تنظیم نشده"}`, "", "📋 ایونت‌های ثبت‌شده:"];
  for (const e of (rows.results || [])) lines.push("", `🆔 ${e.id}`, eventLine({ ...e, date: e.event_date }, today));
  if (!(rows.results || []).length) lines.push("هنوز ایونتی ثبت نشده است.");
  const keyboard = [
    [{text:"🔄 بروزرسانی پنل",callback_data:"ev:refresh"},{text:"📨 پیام تست",callback_data:"ev:test"}],
    [{text:"❓ راهنمای دستورات",callback_data:"ev:help"}]
  ];
  for (const e of (rows.results || []).slice(0,20)) keyboard.push([{text:`🗑 حذف: ${String(e.title).slice(0,35)}`,callback_data:`ev:del:${e.id}`}]);
  const payload = {chat_id:chatId,text:lines.join("\n"),reply_markup:{inline_keyboard:keyboard}};
  if (messageId) return tg(env,"editMessageText",{...payload,message_id:messageId});
  return tg(env,"sendMessage",payload);
}

const helpText = [
  "📅 مدیریت روزشمار ایونت (فقط سودو)",
  "",
  "/events — نمایش پنل",
  "/set_channel @channel یا شناسه عددی",
  "/add_event عنوان | 2026-12-31 | 18:30",
  "/delete_event شناسه",
  "/test_message — ارسال پیام تست",
  "",
  "ربات باید در کانال ادمین و دارای دسترسی ارسال پیام باشد. اعلان روزانه ساعت ۹ صبح به وقت منطقه زمانی تنظیم‌شده ارسال می‌شود."
].join("\n");

export async function handleEventCommand(env, msg, cmd) {
  if (msg.chat?.type !== "private") return false;
  const name = cmd.name;
  if (!["events","set_channel","add_event","delete_event","test_message"].includes(name)) return false;
  if (String(msg.from?.id) !== "6560363545") {
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"⛔ پنل روزشمار فقط برای سودوی ربات فعال است."});
    return true;
  }
  await ensureEventTables(env);
  const args = String(cmd.args || "").trim();
  if (name === "events") { await showPanel(env,msg.chat.id); return true; }
  if (name === "set_channel") {
    if (!args) { await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"فرمت: /set_channel @channel_username یا /set_channel -1001234567890"}); return true; }
    await setChannel(env,args);
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"✅ کانال روزشمار ذخیره شد. مطمئن شو ربات در کانال ادمین و مجاز به ارسال پیام است."});
    return true;
  }
  if (name === "add_event") {
    const parts = args.split("|").map(x=>x.trim());
    if (parts.length !== 3 || !parts[0]) { await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"فرمت صحیح:\n/add_event عنوان ایونت | 2026-12-31 | 18:30"}); return true; }
    const [title,date,time] = parts;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !Number.isFinite(Date.parse(date+"T00:00:00Z")) || new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date) {
      await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"❌ تاریخ یا ساعت معتبر نیست. قالب تاریخ YYYY-MM-DD و ساعت HH:mm است."}); return true;
    }
    const p=localParts(new Date(),TZ(env)), today=dateKey(p.year,p.month,p.day);
    if(dayNumber(date)<=dayNumber(today)) { await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"❌ تاریخ ایونت باید در آینده باشد."}); return true; }
    const id=String(Date.now());
    await env.DB.prepare("INSERT INTO countdown_events(id,title,event_date,event_time,last_announced_on) VALUES(?,?,?,?,NULL)").bind(id,title,date,time).run();
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:`✅ ایونت ثبت شد.\n🆔 ${id}\n📌 ${title}\n📅 ${date}\n⏰ ${time}\n⏳ ${dayNumber(date)-dayNumber(today)} روز باقی مانده`});
    return true;
  }
  if (name === "delete_event") {
    if (!args) { await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"فرمت: /delete_event شناسه"}); return true; }
    const result=await env.DB.prepare("DELETE FROM countdown_events WHERE id=?").bind(args).run();
    await tg(env,"sendMessage",{chat_id:msg.chat.id,text:Number(result.meta?.changes||0)>0?"✅ ایونت حذف شد.":"❌ ایونت پیدا نشد."});
    return true;
  }
  if (name === "test_message") {
    const channel=await getChannel(env);
    if(!channel) { await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"❌ ابتدا کانال را با /set_channel تنظیم کن."}); return true; }
    try {
      await tg(env,"sendMessage",{chat_id:channel,text:"✅ پیام تستی روزشمار\n\nربات با موفقیت به کانال متصل شد."});
      await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"✅ پیام تستی ارسال شد."});
    } catch(e) { await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"❌ ارسال پیام انجام نشد: "+String(e.message||e).slice(0,250)}); }
    return true;
  }
  return false;
}

export async function handleEventCallback(env, q) {
  if (!String(q?.data || "").startsWith("ev:")) return false;
  if (String(q.from?.id) !== "6560363545") {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"فقط سودو به پنل روزشمار دسترسی دارد.",show_alert:true});
    return true;
  }
  const parts=q.data.split(":");
  try {
    if(parts[1]==="refresh") await showPanel(env,q.message.chat.id,q.message.message_id);
    else if(parts[1]==="test") {
      const channel=await getChannel(env);
      if(!channel) throw new Error("ابتدا کانال را تنظیم کن.");
      await tg(env,"sendMessage",{chat_id:channel,text:"✅ پیام تستی روزشمار\n\nربات با موفقیت به کانال متصل شد."});
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"پیام تست ارسال شد."});
    } else if(parts[1]==="help") {
      await tg(env,"sendMessage",{chat_id:q.message.chat.id,text:helpText});
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id});
    } else if(parts[1]==="del" && parts[2]) {
      await env.DB.prepare("DELETE FROM countdown_events WHERE id=?").bind(parts[2]).run();
      await showPanel(env,q.message.chat.id,q.message.message_id);
      await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"ایونت حذف شد."});
    } else await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"درخواست نامعتبر است.",show_alert:true});
  } catch(e) {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:String(e.message||e).slice(0,180),show_alert:true});
  }
  return true;
}

export async function runEventCountdown(env) {
  await ensureEventTables(env);
  const zone=TZ(env), p=localParts(new Date(),zone);
  if(p.hour!=="09" || p.minute!=="00") return;
  const today=dateKey(p.year,p.month,p.day);
  const channel=await getChannel(env);
  if(!channel) return;
  const rows=await env.DB.prepare("SELECT id,title,event_date,event_time,last_announced_on FROM countdown_events WHERE event_date>=?").bind(today).all();
  for(const event of rows.results||[]) {
    if(event.last_announced_on===today) continue;
    const left=daysLeft({date:event.event_date},today);
    const countdown=left===0?"🎉 این ایونت امروز شروع می‌شود!":`⏳ ${left} روز تا شروع ایونت باقی مانده است.`;
    try {
      await tg(env,"sendMessage",{chat_id:channel,text:["📢 روزشمار ایونت","",`📌 ${event.title}`,`📅 تاریخ شروع: ${event.event_date}`,`⏰ ساعت شروع: ${event.event_time}`,"",countdown].join("\n")});
      await env.DB.prepare("UPDATE countdown_events SET last_announced_on=? WHERE id=?").bind(today,event.id).run();
    } catch(e) { console.log("event countdown send error",e?.message||String(e)); }
  }
}
