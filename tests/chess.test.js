import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { Chess } from "chess.js";
import { handleChessApi } from "../src/chess.js";

const token="test-bot-token";
const initialFen=new Chess().fen();

function initData(user) {
  const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});
  const check=[...params.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>k+"="+v).join("\n");
  const secret=createHmac("sha256","WebAppData").update(token).digest();
  const hash=createHmac("sha256",secret).update(check).digest("hex");
  params.set("hash",hash);
  return params.toString();
}
class Statement {
  constructor(db,sql){this.db=db;this.sql=sql;this.values=[];}
  bind(...values){this.values=values;return this;}
  async run(){
    if(this.sql.startsWith("CREATE TABLE"))return {meta:{changes:0}};
    if(this.sql.startsWith("UPDATE chess_games SET fen=")){
      const [fen,moves,status,winner,result,whiteMs,blackMs,turnStartedAt,updated,id,oldFen]=this.values;
      if(!this.db.row||this.db.row.id!==id||this.db.row.status!=="active"||this.db.row.fen!==oldFen)return {meta:{changes:0}};
      Object.assign(this.db.row,{fen,moves_json:moves,status,winner_id:winner,result,clock_white_ms:whiteMs,clock_black_ms:blackMs,turn_started_at:turnStartedAt,updated_at:updated});
      return {meta:{changes:1}};
    }
    if(this.sql.startsWith("UPDATE chess_games SET status='finished'")){
      const [winner,updated,id]=this.values;
      if(!this.db.row||this.db.row.id!==id||this.db.row.status!=="active")return {meta:{changes:0}};
      Object.assign(this.db.row,{status:"finished",winner_id:winner,result:"resigned",updated_at:updated});
      return {meta:{changes:1}};
    }
    throw new Error("Unexpected SQL: "+this.sql);
  }
  async first(){
    if(!this.sql.startsWith("SELECT * FROM chess_games"))throw new Error("Unexpected SELECT: "+this.sql);
    return this.db.row?{...this.db.row}:null;
  }
}
class FakeDB {
  constructor(){this.row={id:"abc123",chat_id:"-100",white_id:"10",white_name:"White",black_id:"20",black_name:"Black",status:"active",fen:initialFen,moves_json:"[]",winner_id:null,result:null,time_control:"rapid",clock_white_ms:600000,clock_black_ms:600000,turn_started_at:Date.now(),updated_at:1};}
  prepare(sql){return new Statement(this,sql);}
}
async function call(db,path,user,body){
  const request=new Request("https://worker.example"+path,{
    method:body?"POST":"GET",
    headers:{"X-Telegram-Init-Data":initData(user),"content-type":"application/json"},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  const response=await handleChessApi(request,{DB:db,BOT_TOKEN:token});
  return {status:response.status,data:await response.json()};
}
const white={id:10,first_name:"White"},black={id:20,first_name:"Black"},outsider={id:30,first_name:"Guest"};

test("chess session is private to the two invited players",async()=>{
  const db=new FakeDB();
  assert.equal((await call(db,"/api/chess/session?id=abc123",outsider)).status,403);
  const own=await call(db,"/api/chess/session?id=abc123",white);
  assert.equal(own.status,200);
  assert.equal(own.data.game.color,"w");
});

test("server validates legal moves and enforces alternating turns",async()=>{
  const db=new FakeDB();
  const first=await call(db,"/api/chess/move",white,{id:"abc123",from:"e2",to:"e4"});
  assert.equal(first.status,200);
  assert.equal(first.data.game.fen.split(" ")[1],"b");

  const outOfTurn=await call(db,"/api/chess/move",white,{id:"abc123",from:"e7",to:"e5"});
  assert.equal(outOfTurn.status,409);

  const second=await call(db,"/api/chess/move",black,{id:"abc123",from:"e7",to:"e5"});
  assert.equal(second.status,200);
  const illegal=await call(db,"/api/chess/move",white,{id:"abc123",from:"a1",to:"a8"});
  assert.equal(illegal.status,400);
});
