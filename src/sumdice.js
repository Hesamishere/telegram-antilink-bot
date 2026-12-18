import { cancelPreviousGames } from "./game-manager.js";
import { applyCustomEmojiPayload } from "./emoji.js";
import { safeJson } from "./config.js";
const API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;
const now=()=>Math.floor(Date.now()/1000);
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const fa=v=>String(v).replace(/\d/g,d=>"۰۱۲۳۴۵۶۷۸۹"[d]);
const nameOf=u=>[u.first_name,u.last_name].filter(Boolean).join(" ")||u.username||"کاربر";
const mention=(id,n)=>String(id)==="0"?`<b>${esc(n)}</b>`:`<a href="tg://user?id=${id}">${esc(n)}</a>`;
async function tg(env,method,payload={}){payload=applyCustomEmojiPayload(method,payload);const r=await fetch(API(env.BOT_TOKEN,method),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});const d=await r.json();if(!d.ok)throw new Error(d.description||method);return d.result;}
async function ensure(env){
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS sum_dice_games(id TEXT PRIMARY KEY,chat_id TEXT NOT NULL,channel_id TEXT,host_id TEXT NOT NULL,host_name TEXT NOT NULL,target_id TEXT NOT NULL,target_name TEXT NOT NULL,dice_count INTEGER NOT NULL,prompt_id INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'active',host_values TEXT NOT NULL DEFAULT '[]',target_values TEXT NOT NULL DEFAULT '[]',created_at INTEGER NOT NULL)").run();
 await env.DB.prepare("CREATE INDEX IF NOT EXISTS sum_dice_active ON sum_dice_games(chat_id,status)").run();
}
function parseCount(s){const x=String(s||"1").replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d)).replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[０-９]/g,d=>"０１２３４５６７８９".indexOf(d));if(!/^\d+$/.test(x))throw new Error("تعداد تاس باید عددی بین ۱ تا ۵۰ باشد.");const n=Number(x);if(n<1||n>50)throw new Error("تعداد تاس باید بین ۱ تا ۵۰ باشد.");return n;}
async function create(env,chatId,channelId,host,target,count){
 if(host?.id==null||!target?.id||String(host.id)===String(target.id)||target.is_bot)throw new Error("میزبان و حریف باید متفاوت باشند.");
 await ensure(env);
 await cancelPreviousGames(env,chatId,"مجموع تاس");
 const id=crypto.randomUUID().replaceAll("-","").slice(0,12);
 const hostName=nameOf(host),targetName=nameOf(target);
 const text=["🎲 <b>چالش مجموع تاس</b>","","👤 میزبان: "+mention(host.id,hostName),"⚔️ حریف: "+mention(target.id,targetName),"🎯 تعداد تاس برای هر نفر: <b>"+fa(count)+"</b>","","هر دو بازیکن باید دقیقاً "+fa(count)+" تاس بیندازند.","🎲 هر بار تاس را در ریپلای مستقیم به همین پیام ارسال کنید.","⏳ ابتدا هر دو نفر تاس‌های خود را کامل کنند؛ سپس نتیجه خودکار اعلام می‌شود."].join("\n");
 const sent=await tg(env,"sendMessage",{chat_id:chatId,text,parse_mode:"HTML",reply_markup:{inline_keyboard:[[{text:"✖️ لغو بازی",callback_data:"sumdice:"+id+":cancel"}]]}});
 try{await tg(env,"pinChatMessage",{chat_id:chatId,message_id:sent.message_id,disable_notification:true});}catch(e){console.log("pin sum dice game failed",e?.message||String(e));}
 await env.DB.prepare("INSERT INTO sum_dice_games(id,chat_id,channel_id,host_id,host_name,target_id,target_name,dice_count,prompt_id,status,host_values,target_values,created_at) VALUES(?,?,?,?,?,?,?,?,?,'active','[]','[]',?)")
 .bind(id,String(chatId),channelId?String(channelId):null,String(host.id),hostName,String(target.id),targetName,count,Number(sent.message_id),now()).run();
}
export async function startSumDiceGame(env,msg,target,count){
 if(!["group","supergroup"].includes(msg.chat.type))throw new Error("این بازی فقط در گروه اجرا می‌شود.");
 // A game started in the group must publish its result only in the group.
 // channel_id is reserved for games explicitly started from the linked channel.
 await create(env,msg.chat.id,null,msg.from,target,count);
}
export async function startSumDiceChannelGame(env,post,groupId,rawArgs){
 const a=String(rawArgs||"").trim().split(/\s+/).filter(Boolean);
 // Accept both /مجموع_تاس @username 5 and /مجموع_تاس 5 @username.
 const usernameToken=a.find(x=>/^@[A-Za-z0-9_]{5,32}$/.test(x));
 const countToken=a.find(x=>x!==usernameToken);
 const username=usernameToken?.slice(1).toLowerCase();
 if(!username)throw new Error("فرمت: /مجموع_تاس @username 5 یا /مجموع_تاس 5 @username");
 const row=await env.DB.prepare("SELECT user_id,username,first_name,last_name FROM group_users WHERE chat_id=? AND username=? ORDER BY updated_at DESC LIMIT 1").bind(String(groupId),username).first();
 if(!row)throw new Error("حریف در گروه متصل شناخته نشده؛ ابتدا باید در گروه پیام داده باشد.");
 const target={id:Number(row.user_id),username:row.username,first_name:row.first_name,last_name:row.last_name};
 const count=parseCount(countToken||"1");const group=await tg(env,"getChat",{chat_id:groupId});if(!["group","supergroup"].includes(group.type))throw new Error("گروه متصل معتبر نیست.");
 const host={id:0,first_name:post.chat?.title||"کانال متصل"};
 await create(env,groupId,post.chat.id,host,target,count);
}
export async function handleSumDiceMessage(env,msg){
 const replyId=Number(msg.reply_to_message?.message_id||0);if(!replyId||msg.dice?.emoji!=="🎲"||!msg.from||msg.from.is_bot)return false;
 await ensure(env);const g=await env.DB.prepare("SELECT * FROM sum_dice_games WHERE chat_id=? AND prompt_id=? AND status='active'").bind(String(msg.chat.id),replyId).first();if(!g)return false;
 const uid=String(msg.from.id),host=uid===String(g.host_id),target=uid===String(g.target_id);if(!host&&!target)return true;
 const key=host?"host_values":"target_values";
 let values=[];
 // Compare-and-swap prevents concurrent dice updates from overwriting one another.
 let saved=false;
 for(let attempt=0;attempt<8;attempt++){
   const current=await env.DB.prepare("SELECT "+key+" AS dice_values FROM sum_dice_games WHERE id=? AND status='active'").bind(g.id).first();
   if(!current) return true;
   let currentValues=[];
   try { const parsed=safeJson(current.dice_values||"[]",[]); if(Array.isArray(parsed)) currentValues=parsed; } catch {}
   if(currentValues.length>=Number(g.dice_count)){
     await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"تاس‌های این بازیکن کامل شده است.",reply_parameters:{message_id:msg.message_id,allow_sending_without_reply:true}});
     return true;
   }
   const nextValues=[...currentValues,Number(msg.dice.value)];
   const result=await env.DB.prepare("UPDATE sum_dice_games SET "+key+"=? WHERE id=? AND status='active' AND "+key+"=?")
     .bind(JSON.stringify(nextValues),g.id,current.dice_values||"[]").run();
   if(Number(result.meta?.changes||0)===1){ values=nextValues; saved=true; break; }
 }
 if(!saved) throw new Error("ثبت تاس به‌دلیل هم‌زمانی ناموفق بود؛ دوباره تلاش کن.");
 const latest=await env.DB.prepare("SELECT host_values,target_values,status FROM sum_dice_games WHERE id=?").bind(g.id).first();
 if(!latest||latest.status!=="active") return true;
 const other=host?safeJson(latest.target_values||"[]",[]):safeJson(latest.host_values||"[]",[]);
 const label=host?g.host_name:g.target_name;
 await tg(env,"sendMessage",{chat_id:msg.chat.id,text:"🎲 "+esc(label)+": "+fa(values.length)+" از "+fa(g.dice_count)+" تاس ثبت شد.",reply_parameters:{message_id:msg.message_id,allow_sending_without_reply:true}});
 if(values.length<Number(g.dice_count)||other.length<Number(g.dice_count))return true;
 const hv=host?values:other,tv=target?values:other,hs=hv.reduce((a,b)=>a+b,0),ts=tv.reduce((a,b)=>a+b,0);
 const winner=hs>ts?"🏆 برنده: "+mention(g.host_id,g.host_name):ts>hs?"🏆 برنده: "+mention(g.target_id,g.target_name):"🤝 نتیجه: مساوی";
 const result=["🏁 <b>بازی مجموع تاس تمام شد</b>","","👤 "+mention(g.host_id,g.host_name)+": <b>"+hv.map(fa).join(" + ")+" = "+fa(hs)+"</b>","👤 "+mention(g.target_id,g.target_name)+": <b>"+tv.map(fa).join(" + ")+" = "+fa(ts)+"</b>","",winner].join("\n");
 const completed=await env.DB.prepare("UPDATE sum_dice_games SET status='done' WHERE id=? AND status='active'").bind(g.id).run();
 if(Number(completed.meta?.changes||0)!==1) return true;
 const finalMessage=await tg(env,"sendMessage",{chat_id:msg.chat.id,text:result,parse_mode:"HTML"});
 try{await tg(env,"pinChatMessage",{chat_id:msg.chat.id,message_id:finalMessage.message_id,disable_notification:true});}catch(e){console.log("pin sum dice result failed",e?.message||String(e));}
 if(g.channel_id)try{
   const published=await tg(env,"sendMessage",{chat_id:g.channel_id,text:result,parse_mode:"HTML"});
   try{await tg(env,"pinChatMessage",{chat_id:g.channel_id,message_id:published.message_id,disable_notification:true});}catch(e){console.log("pin sum dice channel result failed",e?.message||String(e));}
 }catch(e){console.log("sum dice publish error",e?.message||String(e));}
 return true;
}

export async function handleSumDiceCallback(env,q){
 const parts=String(q.data||"").split(":");const id=parts[1],action=parts[2];
 const answer=async(text,alert=false)=>tg(env,"answerCallbackQuery",{callback_query_id:q.id,text,...(alert?{show_alert:true}:{})});
 if(action!=="cancel"||!id){await answer("دکمه نامعتبر است.",true);return true;}
 await ensure(env);
 const g=await env.DB.prepare("SELECT * FROM sum_dice_games WHERE id=?").bind(id).first();
 if(!g||String(g.chat_id)!==String(q.message?.chat?.id)||Number(g.prompt_id)!==Number(q.message?.message_id)){await answer("این پنل بازی معتبر نیست.",true);return true;}
 if(g.status!=="active"){await answer("این بازی قبلاً تمام یا لغو شده است.");return true;}
 let allowed=String(q.from.id)===String(g.host_id);
 if(!allowed){try{const m=await tg(env,"getChatMember",{chat_id:g.chat_id,user_id:q.from.id});allowed=["administrator","creator"].includes(m.status);}catch{}}
 if(!allowed){await answer("فقط میزبان یا ادمین گروه می‌تواند بازی را لغو کند.",true);return true;}
 const changed=await env.DB.prepare("UPDATE sum_dice_games SET status='cancelled' WHERE id=? AND status='active'").bind(id).run();
 if(Number(changed.meta?.changes||0)!==1){await answer("این بازی قبلاً تمام یا لغو شده است.");return true;}
 await answer("بازی لغو شد.");
 await tg(env,"editMessageText",{chat_id:g.chat_id,message_id:Number(g.prompt_id),text:"✖️ <b>این بازی مجموع تاس توسط میزبان یا ادمین لغو شد.</b>",parse_mode:"HTML",reply_markup:{inline_keyboard:[]}});
 return true;
}
