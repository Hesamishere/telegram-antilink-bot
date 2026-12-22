import { Chess } from "chess.js";
import { telegramRequest } from "./telegram.js";

const tg = telegramRequest;
const ALLOWED_ORIGIN = "https://hesamishere.github.io";
const now = () => Math.floor(Date.now() / 1000);
const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

function b64url(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+","-").replaceAll("/","_").replace(/=+$/g,"");
}
async function ensureTable(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS chess_games (
    id TEXT PRIMARY KEY, chat_id TEXT NOT NULL,
    white_id TEXT NOT NULL, white_name TEXT NOT NULL,
    black_id TEXT NOT NULL, black_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', fen TEXT NOT NULL,
    moves_json TEXT NOT NULL DEFAULT '[]', winner_id TEXT,
    result TEXT, invite_message_id INTEGER,
    invited_id TEXT,
    time_control TEXT NOT NULL DEFAULT 'rapid',
    clock_white_ms INTEGER NOT NULL DEFAULT 600000,
    clock_black_ms INTEGER NOT NULL DEFAULT 600000,
    turn_started_at INTEGER,
    draw_offer_by TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  )`).run();
  for (const sql of [
    "ALTER TABLE chess_games ADD COLUMN invited_id TEXT",
    "ALTER TABLE chess_games ADD COLUMN time_control TEXT NOT NULL DEFAULT 'rapid'",
    "ALTER TABLE chess_games ADD COLUMN clock_white_ms INTEGER NOT NULL DEFAULT 600000",
    "ALTER TABLE chess_games ADD COLUMN clock_black_ms INTEGER NOT NULL DEFAULT 600000",
    "ALTER TABLE chess_games ADD COLUMN turn_started_at INTEGER",
    "ALTER TABLE chess_games ADD COLUMN draw_offer_by TEXT"
  ]) { try { await env.DB.prepare(sql).run(); } catch {} }
}
function corsHeaders() {
  return {
    "content-type":"application/json; charset=utf-8",
    "access-control-allow-origin":ALLOWED_ORIGIN,
    "access-control-allow-methods":"GET, POST, OPTIONS",
    "access-control-allow-headers":"content-type, X-Telegram-Init-Data",
    "vary":"Origin"
  };
}
function response(data,status=200) {
  return new Response(JSON.stringify(data),{status,headers:corsHeaders()});
}
function safeEqual(a,b) {
  a=String(a);b=String(b);
  let diff=a.length^b.length;
  for(let i=0;i<Math.max(a.length,b.length);i++) diff|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);
  return diff===0;
}
async function verifyInitData(initData,token) {
  if(!initData||!token) throw new Error("بازی را از داخل تلگرام باز کن.");
  const params=new URLSearchParams(initData),hash=params.get("hash");
  const authDate=Number(params.get("auth_date")||0),time=now();
  if(!hash||!authDate||authDate>time+60||time-authDate>86400) throw new Error("اطلاعات ورود تلگرام نامعتبر یا منقضی شده است.");
  const check=[...params.entries()].filter(([key])=>key!=="hash").sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,value])=>key+"="+value).join("\n");
  const enc=new TextEncoder();
  const webKey=await crypto.subtle.importKey("raw",enc.encode("WebAppData"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const secret=await crypto.subtle.sign("HMAC",webKey,enc.encode(token));
  const signKey=await crypto.subtle.importKey("raw",secret,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const digest=await crypto.subtle.sign("HMAC",signKey,enc.encode(check));
  const actual=[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
  if(!safeEqual(actual,hash)) throw new Error("اعتبار ورود تلگرام تأیید نشد.");
  const raw=params.get("user");
  if(!raw) throw new Error("اطلاعات کاربر تلگرام وجود ندارد.");
  return JSON.parse(raw);
}
async function announceChessResult(env,row) {
  const winner=row.winner_id===row.white_id?row.white_name:row.winner_id===row.black_id?row.black_name:null;
  let text;
  if(row.result==="checkmate") text="🏆 <b>پایان بازی شطرنج!</b>\n\nبرنده: <b>"+esc(winner||"بازیکن")+"</b>\nبا کیش‌ومات بازی را برد.";
  else if(row.result==="resigned") text="🏳️ <b>بازی شطرنج به پایان رسید.</b>\n\n🏆 برنده: <b>"+esc(winner||"بازیکن")+"</b>\nحریف تسلیم شد.";
  else if(row.result==="timeout") text="⏱ <b>زمان بازی تمام شد!</b>\\n\\n🏆 برنده: <b>"+esc(winner||"بازیکن")+"</b>";
  else text="🤝 <b>بازی شطرنج مساوی شد.</b>"+(row.result==="draw_agreed"?"\nهر دو بازیکن با نتیجه مساوی موافقت کردند.":"");
  try { await tg(env,"sendMessage",{chat_id:row.chat_id,text,parse_mode:"HTML",...(row.invite_message_id?{reply_parameters:{message_id:row.invite_message_id,allow_sending_without_reply:true}}:{})}); }
  catch(error) { console.log("chess result announcement failed",error?.message||String(error)); }
}
async function loadGame(env,id) {
  return env.DB.prepare("SELECT * FROM chess_games WHERE id=?").bind(id).first();
}
async function announceAndDelete(env,row) {
  await announceChessResult(env,row);
  await env.DB.prepare("DELETE FROM chess_games WHERE id=?").bind(row.id).run();
}
function materialSummary(moves) {
  const values={p:1,n:3,b:3,r:5,q:9};
  const captured={w:[],b:[]},points={w:0,b:0};
  try {
    const replay=new Chess();
    for(const san of moves) {
      const move=replay.move(san);
      if(move?.captured) {
        const owner=move.color==="w"?"b":"w";
        captured[owner].push(move.captured);
        points[move.color]+=values[move.captured]||0;
      }
    }
  } catch(error) { console.log("chess material replay failed",error?.message||String(error)); }
  return {captured,material:{white:points.w,black:points.b,advantage:points.w-points.b}};
}
function publicGame(row,userId) {
  const color=String(userId)===String(row.white_id)?"w":"b";
  let whiteMs=Number(row.clock_white_ms??600000),blackMs=Number(row.clock_black_ms??600000);
  if(row.status==="active"&&row.turn_started_at) {
    const elapsed=Math.max(0,Date.now()-Number(row.turn_started_at));
    if((new Chess(row.fen)).turn()==="w") whiteMs=Math.max(0,whiteMs-elapsed);
    else blackMs=Math.max(0,blackMs-elapsed);
  }
  const moves=JSON.parse(row.moves_json||"[]");
  const material=materialSummary(moves);
  return {
    id:row.id,status:row.status,fen:row.fen,moves,...material,drawOfferBy:row.draw_offer_by||null,
    white:{id:row.white_id,name:row.white_name},black:{id:row.black_id,name:row.black_name},
    color,winnerId:row.winner_id||null,result:row.result||null,
    timeControl:row.time_control||"rapid",clocks:{whiteMs,blackMs},
    turn:row.status==="active"?(new Chess(row.fen)).turn():null,
    updatedAt:Number(row.updated_at||0)
  };
}
export async function startChessGame(env,msg,username,timeControl="rapid") {
  await ensureTable(env);
  if(!msg.from?.id||!["group","supergroup"].includes(msg.chat?.type)) throw new Error("شطرنج را داخل گروه اجرا کن.");
  const normalized=String(username||"").replace(/^@/,"").toLowerCase();
  if(!/^[a-z0-9_]{5,32}$/.test(normalized)) throw new Error("شناسه حریف معتبر نیست؛ نمونه: /chess @username");
  const target=await env.DB.prepare(
    "SELECT user_id,username,first_name,last_name FROM group_users WHERE chat_id=? AND lower(username)=? ORDER BY updated_at DESC LIMIT 1"
  ).bind(String(msg.chat.id),normalized).first();
  if(!target?.user_id) throw new Error("این کاربر هنوز در گروه شناسایی نشده است؛ باید حداقل یک پیام در گروه فرستاده باشد.");
  if(String(target.user_id)===String(msg.from.id)) throw new Error("نمی‌توانی با خودت بازی کنی.");
  const targetMember=await tg(env,"getChatMember",{chat_id:msg.chat.id,user_id:target.user_id}).catch(()=>null);
  if(!targetMember||["left","kicked"].includes(targetMember.status)||targetMember.user?.is_bot||(targetMember.user?.username&&targetMember.user.username.toLowerCase()!==normalized)) throw new Error("این کاربر دیگر با همین نام کاربری عضو گروه نیست.");
  const presets={rapid:{base:600000,label:"Rapid 10+0"},blitz:{base:180000,label:"Blitz 3+2"},bullet:{base:60000,label:"Bullet 1+0"}};
  if(!presets[timeControl]) timeControl="rapid";
  const id=crypto.randomUUID().replaceAll("-","");
  const creatorName=[msg.from.first_name,msg.from.last_name].filter(Boolean).join(" ")||"بازیکن";
  const targetName=[target.first_name,target.last_name].filter(Boolean).join(" ")||("@"+normalized);
  const creatorIsWhite=(crypto.getRandomValues(new Uint8Array(1))[0]&1)===0;
  const whiteId=creatorIsWhite?String(msg.from.id):String(target.user_id);
  const blackId=creatorIsWhite?String(target.user_id):String(msg.from.id);
  const whiteName=creatorIsWhite?creatorName:targetName;
  const blackName=creatorIsWhite?targetName:creatorName;
  const stamp=now(),initial=new Chess(),clock=presets[timeControl].base;
  await env.DB.prepare("INSERT INTO chess_games(id,chat_id,white_id,white_name,black_id,black_name,invited_id,status,fen,moves_json,time_control,clock_white_ms,clock_black_ms,turn_started_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'pending',?,'[]',?,?,?,NULL,?,?)")
    .bind(id,String(msg.chat.id),whiteId,whiteName,blackId,blackName,String(target.user_id),initial.fen(),timeControl,clock,clock,stamp,stamp).run();
  const sent=await tg(env,"sendMessage",{
    chat_id:msg.chat.id,
    text:"♟️ <b>دعوت به بازی شطرنج</b>\n\n♔ سفید: <a href=\"tg://user?id="+esc(whiteId)+"\">"+esc(whiteName)+"</a>\n♚ سیاه: <a href=\"tg://user?id="+esc(blackId)+"\">"+esc(blackName)+"</a>\n⏱ زمان: <b>"+presets[timeControl].label+"</b>\n🎲 رنگ مهره‌ها تصادفی تعیین شد.\n\nبازیکن سیاه برای پذیرفتن دعوت روی دکمه زیر بزند.",
    parse_mode:"HTML",
    reply_parameters:{message_id:msg.message_id,allow_sending_without_reply:true},
    reply_markup:{inline_keyboard:[[{text:"♟️ پذیرش و شروع بازی",callback_data:"chess:accept:"+id}]]}
  });
  await env.DB.prepare("UPDATE chess_games SET invite_message_id=? WHERE id=?").bind(sent.message_id,id).run();
  return {id};
}
export async function handleChessCallback(env,update,apiOrigin) {
  const q=update?.callback_query;
  const match=String(q?.data||"").match(/^chess:accept:([a-f0-9]{32})$/i);
  if(!match) return false;
  await ensureTable(env);
  const id=match[1].toLowerCase(),row=await loadGame(env,id);
  if(!row||row.status!=="pending") {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"این دعوت دیگر فعال نیست.",show_alert:true});
    return true;
  }
  if(String(q.message?.chat?.id)!==String(row.chat_id)||Number(q.message?.message_id)!==Number(row.invite_message_id)) {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"این دکمه مربوط به دعوت اصلی نیست.",show_alert:true});
    return true;
  }
  if(String(q.from?.id)!==String(row.invited_id||row.black_id)) {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"فقط کاربری که دعوت شده می‌تواند آن را بپذیرد.",show_alert:true});
    return true;
  }
  const me=await tg(env,"getMe");
  const payload=b64url(JSON.stringify({s:id,a:apiOrigin,m:"chess"}));
  const link="https://t.me/"+me.username+"?startapp="+payload;
  const claimed=await env.DB.prepare("UPDATE chess_games SET status='active',turn_started_at=?,updated_at=? WHERE id=? AND status='pending' AND invited_id=?")
    .bind(Date.now(),now(),id,String(q.from.id)).run();
  if(Number(claimed.meta?.changes||0)!==1) {
    await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"این دعوت قبلاً پذیرفته شده است.",show_alert:true});
    return true;
  }
  const text="♟️ <b>بازی شطرنج شروع شد!</b>\n\n♔ سفید: <b>"+esc(row.white_name)+"</b>\n♚ سیاه: <b>"+esc(row.black_name)+"</b>\n⏱ ساعت بازی: <b>"+({rapid:"Rapid 10+0",blitz:"Blitz 3+2",bullet:"Bullet 1+0"}[row.time_control]||"Rapid 10+0")+"</b>\n\nهر دو بازیکن از دکمه زیر وارد صفحه مشترک بازی شوید.";
  const markup={inline_keyboard:[[{text:"♟️ ورود به صفحه شطرنج",url:link}]]};
  try { await tg(env,"editMessageText",{chat_id:q.message.chat.id,message_id:q.message.message_id,text,parse_mode:"HTML",reply_markup:markup}); }
  catch(error) { await tg(env,"sendMessage",{chat_id:q.message.chat.id,text,parse_mode:"HTML",reply_markup:markup}); }
  await tg(env,"answerCallbackQuery",{callback_query_id:q.id,text:"دعوت پذیرفته شد؛ بازی شروع شد."});
  return true;
}
export async function handleChessApi(request,env) {
  const url=new URL(request.url);
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers:corsHeaders()});
  try {
    await ensureTable(env);
    const user=await verifyInitData(request.headers.get("X-Telegram-Init-Data")||"",env.BOT_TOKEN);
    if(request.method==="GET"&&url.pathname==="/api/chess/session") {
      const id=(url.searchParams.get("id")||"").replace(/[^a-f0-9]/gi,"").slice(0,40);
      if(!id) return response({error:"شناسه بازی نامعتبر است."},400);
      let row=await loadGame(env,id);
      if(!row) return response({error:"بازی پیدا نشد."},404);
      if(![String(row.white_id),String(row.black_id)].includes(String(user.id))) return response({error:"این بازی فقط برای دو بازیکن دعوت‌شده قابل دسترسی است."},403);
      if(row.status==="pending") return response({error:"بازیکن دعوت‌شده هنوز دعوت را نپذیرفته است."},409);
      if(row.status==="active"&&row.turn_started_at) {
        const turn=(new Chess(row.fen)).turn();
        const remaining=Number(turn==="w"?row.clock_white_ms:row.clock_black_ms)-Math.max(0,Date.now()-Number(row.turn_started_at));
        if(remaining<=0) {
          const winnerId=turn==="w"?String(row.black_id):String(row.white_id);
          const timed=await env.DB.prepare("UPDATE chess_games SET status='finished',winner_id=?,result='timeout',turn_started_at=NULL,updated_at=? WHERE id=? AND status='active' AND turn_started_at=?")
            .bind(winnerId,now(),id,row.turn_started_at).run();
          if(Number(timed.meta?.changes||0)===1) { row=await loadGame(env,id); await announceAndDelete(env,row); return response({error:"بازی با اتمام زمان به پایان رسید."},410); }
        }
      }
      return response({game:publicGame(row,user.id)});
    }
    if(request.method==="POST"&&url.pathname==="/api/chess/move") {
      const body=await request.json(),id=String(body.id||"").replace(/[^a-f0-9]/gi,"").slice(0,40);
      const row=await loadGame(env,id);
      if(!row) return response({error:"بازی پیدا نشد."},404);
      if(row.status!=="active") return response({error:"این بازی فعال نیست."},409);
      const color=String(user.id)===String(row.white_id)?"w":String(user.id)===String(row.black_id)?"b":null;
      if(!color) return response({error:"فقط دو بازیکن دعوت‌شده اجازه حرکت دارند."},403);
      const game=new Chess(row.fen);
      if(game.turn()!==color) return response({error:"هنوز نوبت تو نیست."},409);
      const elapsed=Math.max(0,Date.now()-Number(row.turn_started_at||Date.now()));
      let whiteMs=Number(row.clock_white_ms),blackMs=Number(row.clock_black_ms);
      if(color==="w") whiteMs-=elapsed; else blackMs-=elapsed;
      if((color==="w"?whiteMs:blackMs)<=0) {
        const winnerId=color==="w"?String(row.black_id):String(row.white_id);
        const timed=await env.DB.prepare("UPDATE chess_games SET status='finished',winner_id=?,result='timeout',turn_started_at=NULL,updated_at=? WHERE id=? AND status='active' AND fen=?")
          .bind(winnerId,now(),id,row.fen).run();
        if(Number(timed.meta?.changes||0)===1) { const finished=await loadGame(env,id); const payload=publicGame(finished,user.id); await announceAndDelete(env,finished); return response({game:payload}); }
        return response({error:"وضعیت ساعت هم‌زمان تغییر کرده است."},409);
      }
      const from=String(body.from||""),to=String(body.to||""),promotion=String(body.promotion||"q").toLowerCase();
      if(!/^[a-h][1-8]$/.test(from)||!/^[a-h][1-8]$/.test(to)||!["q","r","b","n"].includes(promotion)) return response({error:"حرکت نامعتبر است."},400);
      let move;
      try { move=game.move({from,to,promotion}); } catch { move=null; }
      if(!move) return response({error:"این حرکت طبق قوانین شطرنج مجاز نیست."},400);
      let status="active",winnerId=null,resultName=null;
      if(game.isCheckmate()) { status="finished";winnerId=String(user.id);resultName="checkmate"; }
      else if(game.isDraw()) { status="finished";resultName=game.isStalemate()?"stalemate":"draw"; }
      const increment=({rapid:0,blitz:2000,bullet:0}[row.time_control]||0);
      if(color==="w") whiteMs+=increment; else blackMs+=increment;
      const fullHistory=JSON.parse(row.moves_json||"[]");
      fullHistory.push(move.san);
      const updated=await env.DB.prepare("UPDATE chess_games SET fen=?,moves_json=?,status=?,winner_id=?,result=?,clock_white_ms=?,clock_black_ms=?,turn_started_at=?,draw_offer_by=NULL,updated_at=? WHERE id=? AND status='active' AND fen=?")
        .bind(game.fen(),JSON.stringify(fullHistory),status,winnerId,resultName,Math.max(0,whiteMs),Math.max(0,blackMs),status==="active"?Date.now():null,now(),id,row.fen).run();
      if(Number(updated.meta?.changes||0)!==1) return response({error:"حرکت هم‌زمان دیگری ثبت شده؛ صفحه را تازه می‌کنیم."},409);
      const fresh=await loadGame(env,id);
      const payload=publicGame(fresh,user.id);
      if(status==="finished") await announceAndDelete(env,fresh);
      return response({game:payload,lastMove:{from:move.from,to:move.to,san:move.san}});
    }
    if(request.method==="POST"&&url.pathname==="/api/chess/draw") {
      const body=await request.json(),id=String(body.id||"").replace(/[^a-f0-9]/gi,"").slice(0,40);
      const action=String(body.action||"offer");
      const row=await loadGame(env,id);
      if(!row) return response({error:"بازی پیدا نشد."},404);
      if(row.status!=="active") return response({error:"این بازی فعال نیست."},409);
      const isWhite=String(user.id)===String(row.white_id),isBlack=String(user.id)===String(row.black_id);
      if(!isWhite&&!isBlack) return response({error:"فقط دو بازیکن می‌توانند پیشنهاد مساوی بدهند."},403);
      if(action==="offer") {
        if(row.draw_offer_by) return response({error:"یک پیشنهاد مساوی در انتظار پاسخ است."},409);
        const offered=await env.DB.prepare("UPDATE chess_games SET draw_offer_by=?,updated_at=? WHERE id=? AND status='active' AND draw_offer_by IS NULL")
          .bind(String(user.id),now(),id).run();
        if(Number(offered.meta?.changes||0)!==1) return response({error:"وضعیت پیشنهاد مساوی تغییر کرده است."},409);
        return response({game:publicGame(await loadGame(env,id),user.id)});
      }
      if(action==="accept"||action==="decline") {
        if(!row.draw_offer_by||String(row.draw_offer_by)===String(user.id)) return response({error:"پیشنهاد مساوی معتبری از حریف وجود ندارد."},409);
        if(action==="decline") {
          await env.DB.prepare("UPDATE chess_games SET draw_offer_by=NULL,updated_at=? WHERE id=? AND status='active' AND draw_offer_by=?")
            .bind(now(),id,row.draw_offer_by).run();
          return response({game:publicGame(await loadGame(env,id),user.id)});
        }
        const accepted=await env.DB.prepare("UPDATE chess_games SET status='finished',result='draw_agreed',draw_offer_by=NULL,turn_started_at=NULL,updated_at=? WHERE id=? AND status='active' AND draw_offer_by=?")
          .bind(now(),id,row.draw_offer_by).run();
        if(Number(accepted.meta?.changes||0)!==1) return response({error:"پیشنهاد مساوی هم‌زمان تغییر کرده است."},409);
        const finished=await loadGame(env,id),payload=publicGame(finished,user.id);
        await announceAndDelete(env,finished);
        return response({game:payload});
      }
      return response({error:"درخواست مساوی نامعتبر است."},400);
    }
    if(request.method==="POST"&&url.pathname==="/api/chess/resign") {
      const body=await request.json(),id=String(body.id||"").replace(/[^a-f0-9]/gi,"").slice(0,40);
      const row=await loadGame(env,id);
      if(!row) return response({error:"بازی پیدا نشد."},404);
      if(row.status!=="active") return response({error:"این بازی فعال نیست."},409);
      const isWhite=String(user.id)===String(row.white_id),isBlack=String(user.id)===String(row.black_id);
      if(!isWhite&&!isBlack) return response({error:"فقط دو بازیکن می‌توانند بازی را تمام کنند."},403);
      const winnerId=isWhite?String(row.black_id):String(row.white_id);
      const updated=await env.DB.prepare("UPDATE chess_games SET status='finished',winner_id=?,result='resigned',updated_at=? WHERE id=? AND status='active'")
        .bind(winnerId,now(),id).run();
      if(Number(updated.meta?.changes||0)!==1) return response({error:"بازی هم‌زمان به پایان رسیده است."},409);
      const finished=await loadGame(env,id);
      const payload=publicGame(finished,user.id);
      await announceAndDelete(env,finished);
      return response({game:payload});
    }
    return response({error:"مسیر پیدا نشد."},404);
  } catch(error) {
    return response({error:String(error?.message||"خطای سرور").slice(0,220)},400);
  }
}
