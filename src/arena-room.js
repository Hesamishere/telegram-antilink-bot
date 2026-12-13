const encode = (v) => JSON.stringify(v);
const decode = (v, fallback) => { try { return JSON.parse(v || ""); } catch { return fallback; } };

export class ArenaRoom {
  constructor(state, env) { this.state=state; this.env=env; this.sockets=new Map(); this.game=null; this.timer=null; this.lastSave=0; this.ticking=false; }

  async fetch(request) {
    const url=new URL(request.url), id=(url.searchParams.get("id")||"").replace(/[^a-f0-9]/gi,"").slice(0,40);
    const userId=String(request.headers.get("X-Arena-User-Id")||"");
    if(!id||!userId)return new Response("Unauthorized",{status:401});
    if(request.headers.get("Upgrade")!=="websocket") {
      if(url.pathname!=="/refresh")return new Response("Not found",{status:404});
      const row=await this.row(id); if(!row)return new Response("Not found",{status:404});
      if(String(row.creator_id)!==userId)return new Response("Forbidden",{status:403});
      await this.broadcastSnapshot(row); return new Response("OK");
    }
    const row=await this.row(id); if(!row)return new Response("Not found",{status:404});
    if(String(row.creator_id)==="0")return new Response("Open Arena from a channel admin account first",{status:403});
    const pair=new WebSocketPair(), client=pair[0], server=pair[1]; server.accept();
    this.sockets.set(server,{id,userId});
    server.addEventListener("message",e=>this.onMessage(server,e.data).catch(err=>this.send(server,{type:"error",message:String(err?.message||"خطای سرور")})));
    server.addEventListener("close",()=>this.onClose(server)); server.addEventListener("error",()=>this.onClose(server));
    await this.restore(row); await this.sendSnapshot(server,row);
    if(row.status==="running")this.startLoop();
    return new Response(null,{status:101,webSocket:client});
  }

  row(id){return this.env.DB.prepare("SELECT * FROM arena_sessions WHERE id=?").bind(id).first();}
  send(ws,data){try{if(ws.readyState===1)ws.send(encode(data));}catch{}}
  parse(row){return decode(row.state_json,{});}
  publicState(){const g=this.game;return {x:g.x,y:g.y,elapsed:g.elapsed,trail:g.trail.slice(-24),serverTime:Date.now()};}

  async sendSnapshot(ws,row){
    const s=this.game||this.parse(row);
    this.send(ws,{type:"snapshot",status:row.status,players:decode(row.players_json,[]),winnerName:row.winner_name||null,
      state:{x:Number(s.x??500),y:Number(s.y??500),elapsed:Number(s.elapsed||0),trail:Array.isArray(s.trail)?s.trail.slice(-24):[],serverTime:Date.now()}});
  }
  async broadcastSnapshot(row){for(const ws of this.sockets.keys())await this.sendSnapshot(ws,row);}
  async broadcast(data){for(const ws of this.sockets.keys())this.send(ws,data);}

  async onMessage(ws,raw){
    const auth=this.sockets.get(ws);if(!auth)return;
    let msg;try{msg=JSON.parse(String(raw));}catch{return;}
    const row=await this.row(auth.id);if(!row)return;
    if(msg.type==="refresh"){
      if(String(row.creator_id)===auth.userId)await this.broadcastSnapshot(row);
      return;
    }
    if(msg.type!=="start")return;
    if(String(row.creator_id)!==auth.userId){this.send(ws,{type:"error",message:"فقط سازنده Arena می‌تواند بازی را شروع کند."});return;}
    if(row.status!=="open"){this.send(ws,{type:"error",message:"این بازی قبلاً شروع شده است."});return;}
    const players=decode(row.players_json,[]);
    if(players.length<2){this.send(ws,{type:"error",message:"حداقل دو پلیر لازم است."});return;}
    const now=Date.now(),angle=Math.random()*Math.PI*2,speed=3300+Math.random()*700;
    const g={id:auth.id,x:500,y:500,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,elapsed:0,lastTick:now,trail:[],players};
    const updated=await this.env.DB.prepare("UPDATE arena_sessions SET status='running',started_at=?,updated_at=?,state_json=? WHERE id=? AND status='open'")
      .bind(Math.floor(now/1000),Math.floor(now/1000),encode({x:500,y:500,elapsed:0,trail:[],updatedAt:now}),auth.id).run();
    if(!updated.meta||updated.meta.changes!==1){this.send(ws,{type:"error",message:"شروع بازی هم‌زمان انجام شده است."});return;}
    this.game=g;await this.state.storage.put("game",g);
    await this.broadcast({type:"snapshot",status:"running",players,state:this.publicState()});
    this.startLoop();
  }

  async restore(row){
    if(row.status!=="running"||this.game)return;
    const saved=await this.state.storage.get("game");
    if(saved&&saved.id===row.id){this.game=saved;return;}
    const s=this.parse(row),now=Date.now();
    this.game={id:row.id,x:Number(s.x??500),y:Number(s.y??500),vx:Number(s.vx)||0,vy:Number(s.vy)||0,elapsed:Number(s.elapsed||0),lastTick:now,trail:Array.isArray(s.trail)?s.trail.slice(-24):[],players:decode(row.players_json,[])};
    await this.state.storage.put("game",this.game);
  }

  startLoop(){
    if(!this.timer)this.timer=setInterval(()=>this.tick(Date.now()).catch(e=>console.log("Arena tick",e?.message||String(e))),100);
    this.state.storage.setAlarm(Date.now()+1000).catch(()=>{});
  }
  onClose(ws){
    this.sockets.delete(ws);
    if(!this.sockets.size){if(this.timer)clearInterval(this.timer);this.timer=null;if(this.game)this.state.storage.setAlarm(Date.now()+1000).catch(()=>{});}
  }
  async alarm(){
    // While sockets are connected, the 100ms live loop owns ticking.
    // The alarm is only the fallback when every viewer has disconnected.
    if(this.sockets.size){
      await this.state.storage.setAlarm(Date.now()+1000);
      return;
    }
    if(!this.game)this.game=await this.state.storage.get("game")||null;
    if(!this.game)return;
    await this.tick(Date.now());
    if(this.game)await this.state.storage.setAlarm(Date.now()+1000);
  }

  async tick(now){
    if(this.ticking)return;
    this.ticking=true;
    try{
      const g=this.game;if(!g)return;
      let remaining=Math.min(1,Math.max(0,(now-g.lastTick)/1000));g.lastTick=now;
      while(remaining>0){
        const dt=Math.min(.05,remaining);remaining-=dt;
        const damp=Math.exp(-.19*dt);g.vx*=damp;g.vy*=damp;g.x+=g.vx*dt;g.y+=g.vy*dt;
        if(g.x<27){g.x=27;g.vx=Math.abs(g.vx)*.91;}else if(g.x>973){g.x=973;g.vx=-Math.abs(g.vx)*.91;}
        if(g.y<27){g.y=27;g.vy=Math.abs(g.vy)*.91;}else if(g.y>973){g.y=973;g.vy=-Math.abs(g.vy)*.91;}
        g.elapsed+=dt;g.trail.push({x:g.x,y:g.y});if(g.trail.length>24)g.trail.shift();
      }
      if(now-this.lastSave>1000){this.lastSave=now;await this.persist();}
      if((g.elapsed>=7.5&&Math.hypot(g.vx,g.vy)<7)||g.elapsed>=9){await this.finish();return;}
      await this.broadcast({type:"state",status:"running",state:this.publicState()});
    }finally{this.ticking=false;}
  }
  async persist(){
    if(!this.game)return;
    await this.env.DB.prepare("UPDATE arena_sessions SET state_json=?,updated_at=? WHERE id=? AND status='running'")
      .bind(encode({...this.publicState(),vx:this.game.vx,vy:this.game.vy}),Math.floor(Date.now()/1000),this.game.id).run();
    await this.state.storage.put("game",this.game);
  }

  territories(players){
    const list=players.filter(p=>Number(p.points)>0),out=[];
    const split=(a,x,y,w,h)=>{
      if(a.length===1){out.push({p:a[0],x,y,w,h});return;}
      const sum=a.reduce((n,p)=>n+Number(p.points),0);let acc=0,k=0;
      while(k<a.length-1&&(acc<sum/2||k===0)){acc+=Number(a[k].points);k++;}
      const ratio=acc/sum;
      if(w>=h){split(a.slice(0,k),x,y,w*ratio,h);split(a.slice(k),x+w*ratio,y,w*(1-ratio),h);}
      else{split(a.slice(0,k),x,y,w,h*ratio);split(a.slice(k),x,y+h*ratio,w,h*(1-ratio));}
    };
    if(list.length)split([...list].sort((a,b)=>Number(b.points)-Number(a.points)),0,0,1000,1000);
    return out;
  }

  async finish(){
    const g=this.game;if(!g)return;
    const areas=this.territories(g.players);
    let winner=areas.find(r=>g.x>=r.x&&g.x<=r.x+r.w&&g.y>=r.y&&g.y<=r.y+r.h)?.p;
    if(!winner)winner=areas.reduce((best,r)=>{const cx=r.x+r.w/2,cy=r.y+r.h/2,d=(cx-g.x)**2+(cy-g.y)**2;return !best||d<best.d?{p:r.p,d}:best;},null)?.p;
    if(!winner)return;
    const row=await this.row(g.id);if(!row||row.status!=="running")return;
    const players=decode(row.players_json,g.players),now=Math.floor(Date.now()/1000),total=players.reduce((n,p)=>n+(Number(p.points)||0),0);
    const updated=await this.env.DB.prepare("UPDATE arena_sessions SET status='finished',winner_name=?,state_json=?,finished_at=?,updated_at=? WHERE id=? AND status='running'")
      .bind(winner.name,encode({...this.publicState(),updatedAt:Date.now()}),now,now,g.id).run();
    if(!updated.meta||updated.meta.changes!==1)return;
    await this.env.DB.prepare("INSERT OR IGNORE INTO arena_history(session_id,chat_id,winner_name,players_json,total_points,created_at) VALUES(?,?,?,?,?,?)")
      .bind(g.id,String(row.chat_id),winner.name,encode(players),total,now).run();
    for(const p of players){
      const key=String(p.name||"").trim().toLocaleLowerCase();if(!key)continue;
      await this.env.DB.prepare(`INSERT INTO arena_player_stats(chat_id,player_key,player_name,games,wins,points_total,updated_at) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(chat_id,player_key) DO UPDATE SET player_name=excluded.player_name,games=arena_player_stats.games+1,
        wins=arena_player_stats.wins+excluded.wins,points_total=arena_player_stats.points_total+excluded.points_total,updated_at=excluded.updated_at`)
        .bind(String(row.chat_id),key,String(p.name).slice(0,24),1,p.name===winner.name?1:0,Number(p.points)||0,now).run();
    }
    await this.notifyWinner(row,winner.name);
    await this.broadcast({type:"finished",status:"finished",winnerName:winner.name,state:this.publicState(),players});
    this.game=null;await this.state.storage.delete("game");
    if(this.timer)clearInterval(this.timer);this.timer=null;
  }

  async notifyWinner(row,name){
    const claim=await this.env.DB.prepare("UPDATE arena_sessions SET winner_notified=-1 WHERE id=? AND status='finished' AND winner_notified=0").bind(row.id).run();
    if(!claim.meta||claim.meta.changes!==1)return;
    try{
      const base="https://api.telegram.org/bot"+this.env.BOT_TOKEN+"/";
      const r=await fetch(base+"sendMessage",{method:"POST",headers:{"content-type":"application/json"},body:encode({chat_id:row.chat_id,text:"🏆 برنده Arena!\n\n🎉 "+name+" برنده این دور شد!\n\n🏟️ پخش زنده بازی به پایان رسید."})});
      const d=await r.json();if(!d.ok)throw new Error(d.description||"Telegram error");
      await fetch(base+"pinChatMessage",{method:"POST",headers:{"content-type":"application/json"},body:encode({chat_id:row.chat_id,message_id:d.result.message_id,disable_notification:true})}).catch(()=>{});
      await this.env.DB.prepare("UPDATE arena_sessions SET winner_notified=1 WHERE id=?").bind(row.id).run();
    }catch(e){await this.env.DB.prepare("UPDATE arena_sessions SET winner_notified=0 WHERE id=? AND winner_notified=-1").bind(row.id).run();console.log("Arena notify failed",e?.message||String(e));}
  }
}
