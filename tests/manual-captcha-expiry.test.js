import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ManualCaptchaExpiry } from "../src/manual-captcha-expiry.js";

const originalFetch=globalThis.fetch;
const originalNow=Date.now;

afterEach(()=>{
  globalThis.fetch=originalFetch;
  Date.now=originalNow;
});

function createState(){
  const values=new Map();
  let alarmAt=null;
  return {
    values,
    storage:{
      async get(key){return values.get(key);},
      async put(key,value){values.set(key,value);},
      async delete(key){values.delete(key);},
      async setAlarm(value){alarmAt=value;},
      async deleteAlarm(){alarmAt=null;}
    },
    get alarmAt(){return alarmAt;}
  };
}

test("manual CAPTCHA schedule stores only Durable Object state and sets an alarm",async()=>{
  const state=createState();
  const instance=new ManualCaptchaExpiry(state,{});
  const expiresAt=Math.floor(Date.now()/1000)+90;
  const response=await instance.fetch(new Request("https://do.internal/schedule",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({action:"schedule",chatId:"-100123",userId:"456",expiresAt,messageId:789})
  }));
  assert.equal(response.status,200);
  assert.deepEqual(await state.storage.get("manualCaptcha"),{chatId:"-100123",userId:"456",expiresAt,messageId:789,attempts:0});
  assert.equal(state.alarmAt,expiresAt*1000);
});

test("manual CAPTCHA timeout kicks then unbans the user and clears its state",async()=>{
  const state=createState();
  await state.storage.put("manualCaptcha",{chatId:"-100123",userId:"456",expiresAt:100,messageId:789,attempts:0});
  const calls=[];
  globalThis.fetch=async(url,init)=>{
    const body=JSON.parse(init.body);
    calls.push({method:String(url).split("/").pop(),body});
    return new Response(JSON.stringify({ok:true,result:true}),{status:200,headers:{"content-type":"application/json"}});
  };
  Date.now=()=>101000;
  const instance=new ManualCaptchaExpiry(state,{BOT_TOKEN:"test"});
  await instance.alarm();
  assert.deepEqual(calls.slice(0,2).map(x=>x.method),["banChatMember","unbanChatMember"]);
  assert.equal(calls[0].body.user_id,"456");
  assert.equal(calls[1].body.only_if_banned,true);
  assert.equal(await state.storage.get("manualCaptcha"),undefined);
  assert.equal(calls[2].method,"editMessageText");
});

test("manual CAPTCHA cancellation clears the alarm and pending record",async()=>{
  const state=createState();
  await state.storage.put("manualCaptcha",{chatId:"-100123",userId:"456",expiresAt:200,messageId:789,attempts:0});
  const instance=new ManualCaptchaExpiry(state,{});
  const response=await instance.fetch(new Request("https://do.internal/cancel",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"cancel"})
  }));
  assert.equal(response.status,200);
  assert.equal(await state.storage.get("manualCaptcha"),undefined);
  assert.equal(state.alarmAt,null);
});
