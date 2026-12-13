import { applyCustomEmojiPayload } from "./emoji.js";
const BOT_API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;
const APP_URL = "https://hesamishere.github.io/spean-wheel/";

async function tg(env, method, payload = {}) {
  payload = applyCustomEmojiPayload(method, payload);
  const response = await fetch(BOT_API(env.BOT_TOKEN, method), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!result.ok) throw new Error(result.description || "Telegram API error");
  return result.result;
}
function esc(s) { return String(s ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;"); }
function b64url(s) { const bytes=new TextEncoder().encode(s);let binary="";for(const b of bytes)binary+=String.fromCharCode(b);return btoa(binary).replaceAll("+","-").replaceAll("/","_").replace(/=+$/g,""); }
async function launchLink(env,id,origin) {
  const me=await tg(env,"getMe");
  const payload=b64url(JSON.stringify({s:id,a:origin,m:"arena"}));
  return `https://t.me/${me.username}?startapp=${payload}`;
}
async function ensureTable(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS arena_sessions (
    id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, creator_id TEXT NOT NULL, creator_name TEXT NOT NULL,
    players_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'open',
    state_json TEXT NOT NULL DEFAULT '{}', winner_name TEXT, announcement_message_id INTEGER,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER,
    winner_notified INTEGER NOT NULL DEFAULT 0
  )`).run();
  try { await env.DB.prepare("ALTER TABLE arena_sessions ADD COLUMN winner_notified INTEGER NOT NULL DEFAULT 0").run(); } catch {}
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS arena_history (
    session_id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, winner_name TEXT NOT NULL,
    players_json TEXT NOT NULL DEFAULT '[]', total_points INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS arena_player_stats (
    chat_id TEXT NOT NULL, player_key TEXT NOT NULL, player_name TEXT NOT NULL,
    games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
    points_total INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL,
    PRIMARY KEY(chat_id,player_key)
  )`).run();
}
async function createSession(env,chatId,creator,origin,channel=false) {
  await ensureTable(env);
  const id=crypto.randomUUID().replaceAll("-","");
  const now=Math.floor(Date.now()/1000);
  const creatorId=channel?"0":String(creator.id);
  const creatorName=channel?"در انتظار ادمین":([creator.first_name,creator.last_name].filter(Boolean).join(" ")||"سازنده");
  await env.DB.prepare("INSERT INTO arena_sessions(id,chat_id,creator_id,creator_name,created_at,updated_at) VALUES(?,?,?,?,?,?)")
    .bind(id,String(chatId),creatorId,creatorName,now,now).run();
  const link=await launchLink(env,id,origin);
  const chat=await tg(env,"getChat",{chat_id:chatId}).catch(()=>({title:"گروه/کانال"}));
  const title=chat.title||"گروه/کانال";
  const text=channel
    ? "🏟️ <b>Arena جدید ساخته شد!</b>\n\n"+esc(title)+"\nادمین کانال با باز کردن Arena مدیریت بازی را در اختیار می‌گیرد. همه اعضا می‌توانند بازی را زنده تماشا کنند."
    : "🏟️ <b>Arena جدید ساخته شد!</b>\n\nسازنده: <b>"+esc(creatorName)+"</b>\nپلیرها را اضافه کن و بازی را شروع کن؛ بقیه اعضا می‌توانند حرکت توپ را زنده ببینند.";
  const message=await tg(env,"sendMessage",{chat_id:chatId,text,parse_mode:"HTML",reply_markup:{inline_keyboard:[[{text:"🏟️ باز کردن Arena زنده",url:link}]]}});
  try { await tg(env,"pinChatMessage",{chat_id:chatId,message_id:message.message_id,disable_notification:true}); }
  catch(error) { console.log("pin arena start failed",error?.message||String(error)); }
  await env.DB.prepare("UPDATE arena_sessions SET announcement_message_id=? WHERE id=?").bind(message.message_id,id).run();
  return {id,link};
}
export async function createArenaSession(env,chatId,creator,origin) {
  if(!creator?.id)throw new Error("برای ساخت Arena باید با حساب شخصی دستور را اجرا کنی.");
  return createSession(env,chatId,creator,origin,false);
}
export async function createChannelArenaSession(env,chatId,origin) {
  return createSession(env,chatId,null,origin,true);
}
async function verifyInitData(initData,token) {
  if(!initData||!token)throw new Error("Mini App باید از داخل تلگرام باز شود.");
  const params=new URLSearchParams(initData),hash=params.get("hash"),authDate=Number(params.get("auth_date")||0),now=Math.floor(Date.now()/1000);
  if(!hash||!authDate||authDate>now+60||now-authDate>86400)throw new Error("اطلاعات ورود تلگرام نامعتبر یا منقضی شده است.");
  const check=[...params.entries()].filter(([k])=>k!=="hash").sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");
  const enc=new TextEncoder();
  const webKey=await crypto.subtle.importKey("raw",enc.encode("WebAppData"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const secret=await crypto.subtle.sign("HMAC",webKey,enc.encode(token));
  const signKey=await crypto.subtle.importKey("raw",secret,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const digest=await crypto.subtle.sign("HMAC",signKey,enc.encode(check));
  const actual=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
  if(actual!==hash)throw new Error("اعتبار ورود تلگرام تأیید نشد.");
  const user=params.get("user");if(!user)throw new Error("اطلاعات کاربر تلگرام وجود ندارد.");
  return JSON.parse(user);
}
function response(data,status,origin) {
  const allowed="https://hesamishere.github.io";
  return new Response(JSON.stringify(data),{status,headers:{
    "content-type":"application/json; charset=utf-8",
    "access-control-allow-origin":allowed,"access-control-allow-methods":"GET, POST, OPTIONS",
    "access-control-allow-headers":"content-type, X-Telegram-Init-Data","vary":"Origin"
  }});
}
async function loadRow(env,id) { return env.DB.prepare("SELECT * FROM arena_sessions WHERE id=?").bind(id).first(); }
async function notifyArenaWinner(env,row,apiOrigin) {
  const claim=await env.DB.prepare("UPDATE arena_sessions SET winner_notified=-1 WHERE id=? AND status='finished' AND winner_notified=0").bind(row.id).run();
  if(!claim.meta||claim.meta.changes!==1)return;
  try {
    const message="🏆 <b>برنده Arena!</b>\n\n🎉 <b>"+esc(row.winner_name)+"</b> برنده این دور شد!\n\n🏟️ پخش زنده بازی به پایان رسید.";
    const sent=await tg(env,"sendMessage",{chat_id:row.chat_id,text:message,parse_mode:"HTML"});
    try { await tg(env,"pinChatMessage",{chat_id:row.chat_id,message_id:sent.message_id,disable_notification:true}); }
    catch(pinError) { console.log("pin arena winner failed",pinError?.message||String(pinError)); }
    await env.DB.prepare("UPDATE arena_sessions SET winner_notified=1 WHERE id=?").bind(row.id).run();
  } catch(error) {
    await env.DB.prepare("UPDATE arena_sessions SET winner_notified=0 WHERE id=? AND winner_notified=-1").bind(row.id).run();
    throw error;
  }
}
function parseJson(s,fallback) { try{return JSON.parse(s||"");}catch{return fallback;} }
async function signArenaTicket(env, payload) {
  const data=b64url(JSON.stringify(payload));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.BOT_TOKEN),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(data));
  const sig=[...new Uint8Array(signature)].map(b=>b.toString(16).padStart(2,"0")).join("");
  return data+"."+sig;
}
async function verifyArenaTicket(env, ticket) {
  const [data,sig]=String(ticket||"").split(".");
  if(!data||!sig)throw new Error("مجوز اتصال زنده نامعتبر است.");
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.BOT_TOKEN),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(data));
  const expected=[...new Uint8Array(signature)].map(b=>b.toString(16).padStart(2,"0")).join("");
  if(sig!==expected)throw new Error("مجوز اتصال زنده تأیید نشد.");
  const normalized=data.replaceAll("-","+").replaceAll("_","/");
  const payload=JSON.parse(atob(normalized+"=".repeat((4-normalized.length%4)%4)));
  if(!payload.id||!payload.uid||Number(payload.exp)<Math.floor(Date.now()/1000))throw new Error("مجوز اتصال زنده منقضی شده است.");
  return payload;
}

export async function handleArenaApi(request,env) {
  const origin=request.headers.get("Origin")||"",url=new URL(request.url);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{
    "access-control-allow-origin":"https://hesamishere.github.io","access-control-allow-methods":"GET, POST, OPTIONS",
    "access-control-allow-headers":"content-type, X-Telegram-Init-Data","vary":"Origin"
  }});
  try {
    await ensureTable(env);
    if(url.pathname==="/api/arena/live"&&request.headers.get("Upgrade")==="websocket") {
      const ticket=await verifyArenaTicket(env,url.searchParams.get("ticket"));
      const id=String(ticket.id).replace(/[^a-f0-9]/gi,"").slice(0,40);
      if(!id||!env.ARENA_ROOMS)return response({error:"سرویس اتصال زنده تنظیم نشده است."},503,origin);
      const headers=new Headers(request.headers);headers.set("X-Arena-User-Id",String(ticket.uid));
      const upstream=new Request("https://arena-room/connect?id="+encodeURIComponent(id),{method:"GET",headers});
      const room=env.ARENA_ROOMS.get(env.ARENA_ROOMS.idFromName(id));
      return room.fetch(upstream);
    }
    const user=await verifyInitData(request.headers.get("X-Telegram-Init-Data")||"",env.BOT_TOKEN);
    if(request.method==="POST"&&url.pathname==="/api/arena/ticket") {
      const body=await request.json(),id=String(body.id||"").replace(/[^a-f0-9]/gi,"").slice(0,40);
      if(!id)return response({error:"شناسه Arena نامعتبر است."},400,origin);
      const row=await loadRow(env,id);if(!row)return response({error:"Arena پیدا نشد."},404,origin);
      if(String(row.creator_id)==="0")return response({error:"ابتدا ادمین کانال باید Arena را باز کند."},403,origin);
      const ticket=await signArenaTicket(env,{id,uid:String(user.id),exp:Math.floor(Date.now()/1000)+300});
      return response({ticket},200,origin);
    }
    if(request.method==="GET"&&url.pathname==="/api/arena/session") {
      const id=(url.searchParams.get("id")||"").replace(/[^a-f0-9]/gi,"").slice(0,40);
      if(!id)return response({error:"شناسه Arena نامعتبر است."},400,origin);
      let row=await loadRow(env,id);if(!row)return response({error:"Arena پیدا نشد."},404,origin);
      if(row.status==="finished"&&Number(row.winner_notified||0)===0) { try { await notifyArenaWinner(env,row,new URL(request.url).origin); row=await loadRow(env,id); } catch(error) { console.log("arena winner notification retry failed",error?.message||String(error)); } }
      if(String(row.creator_id)==="0") {
        const member=await tg(env,"getChatMember",{chat_id:row.chat_id,user_id:user.id}).catch(()=>null);
        if(!member||!["administrator","creator"].includes(member.status))return response({error:"فقط ادمین کانال می‌تواند Arena را مدیریت کند."},403,origin);
        const name=[user.first_name,user.last_name].filter(Boolean).join(" ")||"ادمین کانال";
        await env.DB.prepare("UPDATE arena_sessions SET creator_id=?,creator_name=? WHERE id=? AND creator_id='0' AND status='open'").bind(String(user.id),name,id).run();
        row=await loadRow(env,id);
      }
      const state=parseJson(row.state_json,{});
      const history=await env.DB.prepare("SELECT session_id,winner_name,players_json,total_points,created_at FROM arena_history WHERE chat_id=? ORDER BY created_at DESC LIMIT 100").bind(String(row.chat_id)).all();
      const playerStats=await env.DB.prepare("SELECT player_name,games,wins,points_total FROM arena_player_stats WHERE chat_id=? ORDER BY wins DESC,points_total DESC,player_name COLLATE NOCASE LIMIT 100").bind(String(row.chat_id)).all();
      return response({arena:{id:row.id,chatId:row.chat_id,creatorId:row.creator_id,creatorName:row.creator_name,
        players:parseJson(row.players_json,[]),status:row.status,winnerName:row.winner_name,state,
        history:(history.results||[]).map(h=>({sessionId:h.session_id,name:h.winner_name,players:parseJson(h.players_json,[]),total:h.total_points,createdAt:h.created_at})),
        playerStats:playerStats.results||[],isCreator:String(user.id)===String(row.creator_id)}},200,origin);
    }
    if(request.method==="POST") {
      const body=await request.json(),id=String(body.id||"").replace(/[^a-f0-9]/gi,"").slice(0,40);
      const row=await loadRow(env,id);if(!row)return response({error:"Arena پیدا نشد."},404,origin);
      if(String(row.creator_id)!==String(user.id))return response({error:"فقط سازنده Arena می‌تواند این کار را انجام دهد."},403,origin);
      if(url.pathname==="/api/arena/save") {
        if(row.status!=="open")return response({error:"بازی شروع شده و دیگر قابل ویرایش نیست."},409,origin);
        const players=Array.isArray(body.players)?body.players:[];
        if(players.length<2||players.length>40)return response({error:"تعداد پلیرها باید بین ۲ تا ۴۰ نفر باشد."},400,origin);
        const clean=players.map(p=>({id:String(p.id||crypto.randomUUID()).slice(0,80),name:String(p.name||"").trim().slice(0,24),points:Number(p.points)}));
        if(clean.some(p=>!p.name||!Number.isSafeInteger(p.points)||p.points<1||p.points>1000000000))return response({error:"نام یا پوینت یکی از پلیرها نامعتبر است."},400,origin);
        await env.DB.prepare("UPDATE arena_sessions SET players_json=?,updated_at=? WHERE id=? AND status='open'").bind(JSON.stringify(clean),Math.floor(Date.now()/1000),id).run();
        return response({ok:true},200,origin);
      }
      if(url.pathname==="/api/arena/start") {
        if(row.status!=="open")return response({error:"این بازی قبلاً شروع شده است."},409,origin);
        const players=parseJson(row.players_json,[]);
        if(players.length<2)return response({error:"حداقل دو پلیر لازم است."},400,origin);
        const now=Math.floor(Date.now()/1000);
        const result=await env.DB.prepare("UPDATE arena_sessions SET status='running',started_at=?,updated_at=?,state_json=? WHERE id=? AND status='open'")
          .bind(now,now,JSON.stringify({x:500,y:500,trail:[],elapsed:0,updatedAt:Date.now()}),id).run();
        if(!result.meta||result.meta.changes!==1)return response({error:"شروع بازی هم‌زمان انجام شده است."},409,origin);
        return response({ok:true,startedAt:now},200,origin);
      }
      if(url.pathname==="/api/arena/state") {
        if(row.status!=="running")return response({error:"بازی در حال اجرا نیست."},409,origin);
        const s=body.state||{};
        const x=Number(s.x),y=Number(s.y),elapsed=Number(s.elapsed);
        if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1000||y<0||y>1000||!Number.isFinite(elapsed)||elapsed<0)return response({error:"وضعیت بازی نامعتبر است."},400,origin);
        const state={x,y,elapsed,trail:Array.isArray(s.trail)?s.trail.slice(-18).map(p=>({x:Number(p.x),y:Number(p.y)})).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1000&&p.y>=0&&p.y<=1000):[],updatedAt:Date.now()};
        await env.DB.prepare("UPDATE arena_sessions SET state_json=?,updated_at=? WHERE id=? AND status='running'").bind(JSON.stringify(state),Math.floor(Date.now()/1000),id).run();
        return response({ok:true},200,origin);
      }
      if(url.pathname==="/api/arena/finish") {
        if(row.status!=="running")return response({error:"این بازی قبلاً تمام شده است."},409,origin);
        const players=parseJson(row.players_json,[]),winnerName=String(body.winnerName||"").trim();
        if(!players.some(p=>p.name===winnerName))return response({error:"برنده جزو پلیرهای این بازی نیست."},400,origin);
        const finalState=body.state||parseJson(row.state_json,{});
        const now=Math.floor(Date.now()/1000);
        const totalPoints=players.reduce((sum,p)=>sum+(Number(p.points)||0),0);
        const result=await env.DB.prepare("UPDATE arena_sessions SET status='finished',winner_name=?,state_json=?,finished_at=?,updated_at=? WHERE id=? AND status='running'")
          .bind(winnerName,JSON.stringify({...finalState,updatedAt:Date.now()}),now,now,id).run();
        if(!result.meta||result.meta.changes!==1)return response({error:"نتیجه قبلاً ثبت شده است."},409,origin);
        await env.DB.prepare("INSERT OR IGNORE INTO arena_history(session_id,chat_id,winner_name,players_json,total_points,created_at) VALUES(?,?,?,?,?,?)")
          .bind(id,String(row.chat_id),winnerName,JSON.stringify(players),totalPoints,now).run();
        for(const player of players){
          const playerKey=String(player.name||"").trim().toLocaleLowerCase();
          if(!playerKey)continue;
          await env.DB.prepare(`INSERT INTO arena_player_stats(chat_id,player_key,player_name,games,wins,points_total,updated_at)
            VALUES(?,?,?,?,?,?,?)
            ON CONFLICT(chat_id,player_key) DO UPDATE SET player_name=excluded.player_name,
            games=arena_player_stats.games+1,wins=arena_player_stats.wins+excluded.wins,
            points_total=arena_player_stats.points_total+excluded.points_total,updated_at=excluded.updated_at`)
            .bind(String(row.chat_id),playerKey,String(player.name).slice(0,24),1,player.name===winnerName?1:0,Number(player.points)||0,now).run();
        }
        const finishedRow=await loadRow(env,id);
        let notificationPending=false;
        try { await notifyArenaWinner(env,finishedRow,new URL(request.url).origin); }
        catch(error) { notificationPending=true; console.log("arena winner notification failed",error?.message||String(error)); }
        return response({ok:true,winnerName,notificationPending},200,origin);
      }
    }
    return response({error:"مسیر پیدا نشد."},404,origin);
  } catch(error) {
    return response({error:String(error?.message||"خطای سرور").slice(0,220)},400,origin);
  }
}
