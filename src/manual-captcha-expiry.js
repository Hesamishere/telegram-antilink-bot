import { telegramRequest } from "./telegram.js";

export class ManualCaptchaExpiry {
  constructor(state, env) { this.state=state; this.env=env; }

  async fetch(request) {
    if(request.method!=="POST") return new Response("Method not allowed",{status:405});
    let body;
    try { body=await request.json(); } catch { return new Response("Bad request",{status:400}); }
    if(body.action==="schedule") {
      const chatId=String(body.chatId||""), userId=String(body.userId||"");
      const expiresAt=Number(body.expiresAt), messageId=Number(body.messageId)||0;
      if(!/^-?\d{1,20}$/.test(chatId)||!/^\d{1,20}$/.test(userId)||!Number.isInteger(expiresAt)||expiresAt<=Math.floor(Date.now()/1000)) return new Response("Invalid schedule",{status:400});
      await this.state.storage.put("manualCaptcha",{chatId,userId,expiresAt,messageId,attempts:0});
      await this.state.storage.setAlarm(expiresAt*1000);
      return Response.json({ok:true});
    }
    if(body.action==="cancel") {
      await this.state.storage.delete("manualCaptcha");
      await this.state.storage.deleteAlarm();
      return Response.json({ok:true});
    }
    return new Response("Not found",{status:404});
  }

  async alarm() {
    const record=await this.state.storage.get("manualCaptcha");
    if(!record) return;
    const remaining=record.expiresAt*1000-Date.now();
    if(remaining>0) { await this.state.storage.setAlarm(record.expiresAt*1000); return; }
    try {
      await telegramRequest(this.env,"banChatMember",{chat_id:record.chatId,user_id:record.userId});
      await telegramRequest(this.env,"unbanChatMember",{chat_id:record.chatId,user_id:record.userId,only_if_banned:true});
      await this.state.storage.delete("manualCaptcha");
      if(record.messageId) {
        try {
          await telegramRequest(this.env,"editMessageText",{chat_id:record.chatId,message_id:record.messageId,text:"⏰ زمان تست کپچا تمام شد؛ کاربر از گروه اخراج شد.",reply_markup:{inline_keyboard:[]}});
        } catch(error) { console.log("manual CAPTCHA timeout message edit failed",error?.message||String(error)); }
      }
    } catch(error) {
      const attempts=Number(record.attempts||0)+1;
      console.log("manual CAPTCHA timeout kick failed",error?.message||String(error));
      if(attempts<10) {
        await this.state.storage.put("manualCaptcha",{...record,attempts});
        await this.state.storage.setAlarm(Date.now()+30000);
      } else {
        const permissions={can_send_messages:true,can_send_audios:true,can_send_documents:true,can_send_photos:true,can_send_videos:true,can_send_video_notes:true,can_send_voice_notes:true,can_send_polls:true,can_send_other_messages:true,can_add_web_page_previews:true,can_invite_users:true};
        try { await telegramRequest(this.env,"restrictChatMember",{chat_id:record.chatId,user_id:record.userId,permissions}); } catch {}
        await this.state.storage.delete("manualCaptcha");
      }
    }
  }
}
