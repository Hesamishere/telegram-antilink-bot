const json = (value) => JSON.stringify(value);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class ArenaRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sockets = new Map();
    this.timer = null;
    this.game = null;
    this.lastPersist = 0;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const id = (url.searchParams.get("id") || "").replace(/[^a-f0-9]/gi, "").slice(0, 40);
    const userId = String(request.headers.get("X-Arena-User-Id") || "");
    if (!id || !userId) return new Response("Unauthorized", { status: 401 });

    if (request.headers.get("Upgrade") !== "websocket") {
      if (url.pathname === "/refresh") {
        const row = await this.loadRow(id);
        if (!row) return new Response("Not found", { status: 404 });
        if (String(row.creator_id) !== userId) return new Response("Forbidden", { status: 403 });
        await this.broadcastSnapshot(row);
        return new Response("OK");
      }
      return new Response("Not found", { status: 404 });
    }

    const row = await this.loadRow(id);
    if (!row) return new Response("Arena not found", { status: 404 });
    if (String(row.creator_id) === "0") return new Response("Open Arena from an admin account first", { status: 403 });

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    this.sockets.set(server, { userId, id });
    server.addEventListener("message", (event) => this.onMessage(server, event.data).catch((error) => {
      this.send(server, { type: "error", message: String(error?.message || "Arena error") });
    }));
    server.addEventListener("close", () => this.onClose(server));
    server.addEventListener("error", () => this.onClose(server));

    await this.restoreGame(row);
    await this.sendSnapshot(server, row);
    if (row.status === "running") this.startLoop();
    return new Response(null, { status: 101, webSocket: client });
  }

  async loadRow(id) {
    return this.env.DB.prepare("SELECT * FROM arena_sessions WHERE id=?").bind(id).first();
  }

  send(socket, payload) {
    try {
      if (socket.readyState === 1) socket.send(json(payload));
    } catch {}
  }

  async sendSnapshot(socket, row) {
    const game = this.game || this.parse(row.state_json, {});
    this.send(socket, {
      type: "snapshot",
      status: row.status,
      players: this.parse(row.players_json, []),
      winnerName: row.winner_name || null,
      state: {
        x: Number(game.x ?? 500), y: Number(game.y ?? 500),
        elapsed: Number(game.elapsed || 0), trail: Array.isArray(game.trail) ? game.trail.slice(-24) : [],
        serverTime: Date.now()
      }
    });
  }

  async broadcastSnapshot(row) {
    for (const socket of this.sockets.keys()) await this.sendSnapshot(socket, row);
  }

  async onMessage(socket, raw) {
    const identity = this.sockets.get(socket);
    if (!identity) return;
    let message;
    try { message = JSON.parse(String(raw)); } catch { return; }
    const row = await this.loadRow(identity.id);
    if (!row) return this.send(socket, { type: "error", message: "Arena پیدا نشد." });

    if (message.type === "refresh") {
      if (String(row.creator_id) !== identity.userId) return;
      await this.broadcastSnapshot(row);
      return;
    }

    if (message.type === "start") {
      if (String(row.creator_id) !== identity.userId) {
        this.send(socket, { type: "error", message: "فقط سازنده Arena می‌تواند بازی را شروع کند." });
        return;
      }
      if (row.status !== "open") {
        this.send(socket, { type: "error", message: "این بازی قبلاً شروع شده است." });
        return;
      }
      const players = this.parse(row.players_json, []);
      if (players.length < 2) {
        this.send(socket, { type: "error", message: "حداقل دو پلیر لازم است." });
        return;
      }
      const now = Date.now();
      const angle = Math.random() * Math.PI * 2;
      const speed = 3300 + Math.random() * 700;
      const game = {
        x: 500, y: 500, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        elapsed: 0, startedAt: now, lastTick: now, trail: [], players
      };
      const result = await this.env.DB.prepare(
        "UPDATE arena_sessions SET status='running',started_at=?,updated_at=?,state_json=? WHERE id=? AND status='open'"
      ).bind(Math.floor(now / 1000), Math.floor(now / 1000), json({ x: 500, y: 500, elapsed: 0, trail: [], updatedAt: now }), identity.id).run();
      if (!result.meta || result.meta.changes !== 1) {
        this.send(socket, { type: "error", message: "شروع بازی هم‌زمان انجام شده است." });
        return;
      }
      this.game = game;
      await this.state.storage.put("game", game);
      await this.broadcast({ type: "snapshot", status: "running", players, state: this.publicState() });
      this.startLoop();
    }
  }

  async restoreGame(row) {
    if (row.status !== "running" || this.game) return;
    const saved = await this.state.storage.get("game");
    if (saved && Array.isArray(saved.players)) {
      this.game = saved;
      return;
    }
    const state = this.parse(row.state_json, {});
    const players = this.parse(row.players_json, []);
    const now = Date.now();
    this.game = {
      x: Number(state.x ?? 500), y: Number(state.y ?? 500), vx: 0, vy: 0,
      elapsed: Number(state.elapsed || 0), startedAt: now - Number(state.elapsed || 0) * 1000,
      lastTick: now, trail: Array.isArray(state.trail) ? state.trail.slice(-24) : [], players
    };
  }

  publicState() {
    const g = this.game;
    return {
      x: g.x, y: g.y, elapsed: g.elapsed, trail: g.trail.slice(-24),
      serverTime: Date.now()
    };
  }

  startLoop() {
    if (!this.timer) this.timer = setInterval(() => this.tick(Date.now()).catch((error) => {
      console.log("Arena simulation tick failed", error?.message || String(error));
    }), 100);
    this.state.storage.setAlarm(Date.now() + 1000).catch(() => {});
  }

  onClose(socket) {
    this.sockets.delete(socket);
    if (this.sockets.size === 0) {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      if (this.game) this.state.storage.setAlarm(Date.now() + 1000).catch(() => {});
    }
  }

  async alarm() {
    if (!this.game) return;
    await this.tick(Date.now());
    if (this.game) await this.state.storage.setAlarm(Date.now() + 1000);
  }

  async tick(now) {
    const g = this.game;
    if (!g) return;
    let remaining = Math.min(1, Math.max(0, (now - g.lastTick) / 1000));
    g.lastTick = now;
    while (remaining > 0) {
      const dt = Math.min(0.05, remaining);
      remaining -= dt;
      const damping = Math.exp(-0.19 * dt);
      g.vx *= damping; g.vy *= damping;
      g.x += g.vx * dt; g.y += g.vy * dt;
      if (g.x < 27) { g.x = 27; g.vx = Math.abs(g.vx) * 0.91; }
      else if (g.x > 973) { g.x = 973; g.vx = -Math.abs(g.vx) * 0.91; }
      if (g.y < 27) { g.y = 27; g.vy = Math.abs(g.vy) * 0.91; }
      else if (g.y > 973) { g.y = 973; g.vy = -Math.abs(g.vy) * 0.91; }
      g.elapsed += dt;
      g.trail.push({ x: g.x, y: g.y });
      if (g.trail.length > 24) g.trail.shift();
    }

    if (now - this.lastPersist >= 1000) {
      this.lastPersist = now;
      await this.persistState();
    }
    if ((g.elapsed >= 7.5 && Math.hypot(g.vx, g.vy) < 7) || g.elapsed >= 9) {
      await this.finishGame();
      return;
    }
    await this.broadcast({ type: "state", status: "running", state: this.publicState() });
  }

  async persistState() {
    if (!this.game) return;
    const state = this.publicState();
    await this.env.DB.prepare("UPDATE arena_sessions SET state_json=?,updated_at=? WHERE id=? AND status='running'")
      .bind(json(state), Math.floor(Date.now() / 1000), this.sockets.values().next().value?.id || this.state.id.name || "").run()
      .catch(() => {});
    await this.state.storage.put("game", this.game);
  }

  splitTerritories(players) {
    const list = players.filter((p) => Number(p.points) > 0);
    const rects = [];
    const split = (arr, x, y, w, h) => {
      if (arr.length === 1) { rects.push({ p: arr[0], x, y, w, h }); return; }
      const sum = arr.reduce((n, p) => n + Number(p.points), 0);
      let acc = 0, k = 0;
      while (k < arr.length - 1 && (acc < sum / 2 || k === 0)) { acc += Number(arr[k].points); k++; }
      const ratio = acc / sum;
      if (w >= h) { split(arr.slice(0, k), x, y, w * ratio, h); split(arr.slice(k), x + w * ratio, y, w * (1 - ratio), h); }
      else { split(arr.slice(0, k), x, y, w, h * ratio); split(arr.slice(k), x, y + h * ratio, w, h * (1 - ratio)); }
    };
    if (list.length) split([...list].sort((a, b) => Number(b.points) - Number(a.points)), 0, 0, 1000, 1000);
    return rects;
  }

  async finishGame() {
    const g = this.game;
    if (!g) return;
    const territories = this.splitTerritories(g.players);
    let winner = territories.find((r) => g.x >= r.x && g.x <= r.x + r.w && g.y >= r.y && g.y <= r.y + r.h)?.p;
    if (!winner) {
      winner = territories.reduce((best, r) => {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2, d = (cx - g.x) ** 2 + (cy - g.y) ** 2;
        return !best || d < best.d ? { p: r.p, d } : best;
      }, null)?.p;
    }
    if (!winner) return;
    const id = [...this.sockets.values()][0]?.id || this.state.id.name || "";
    const row = id ? await this.loadRow(id) : null;
    if (!row || row.status !== "running") return;
    const players = this.parse(row.players_json, g.players);
    const now = Math.floor(Date.now() / 1000);
    const total = players.reduce((sum, p) => sum + (Number(p.points) || 0), 0);
    const result = await this.env.DB.prepare(
      "UPDATE arena_sessions SET status='finished',winner_name=?,state_json=?,finished_at=?,updated_at=? WHERE id=? AND status='running'"
    ).bind(winner.name, json({ x: g.x, y: g.y, elapsed: g.elapsed, trail: g.trail, updatedAt: Date.now() }), now, now, id).run();
    if (!result.meta || result.meta.changes !== 1) return;
    await this.env.DB.prepare("INSERT OR IGNORE INTO arena_history(session_id,chat_id,winner_name,players_json,total_points,created_at) VALUES(?,?,?,?,?,?)")
      .bind(id, String(row.chat_id), winner.name, json(players), total, now).run();
    for (const player of players) {
      const key = String(player.name || "").trim().toLocaleLowerCase();
      if (!key) continue;
      await this.env.DB.prepare(`INSERT INTO arena_player_stats(chat_id,player_key,player_name,games,wins,points_total,updated_at)
        VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(chat_id,player_key) DO UPDATE SET player_name=excluded.player_name,
        games=arena_player_stats.games+1,wins=arena_player_stats.wins+excluded.wins,
        points_total=arena_player_stats.points_total+excluded.points_total,updated_at=excluded.updated_at`)
        .bind(String(row.chat_id), key, String(player.name).slice(0, 24), 1, player.name === winner.name ? 1 : 0, Number(player.points) || 0, now).run();
    }
    await this.notifyWinner(row, winner.name);
    await this.broadcast({ type: "finished", status: "finished", winnerName: winner.name, state: this.publicState(), players });
    this.game = null;
    await this.state.storage.delete("game");
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async notifyWinner(row, winnerName) {
    const claim = await this.env.DB.prepare("UPDATE arena_sessions SET winner_notified=-1 WHERE id=? AND status='finished' AND winner_notified=0").bind(row.id).run();
    if (!claim.meta || claim.meta.changes !== 1) return;
    try {
      const base = `https://api.telegram.org/bot${this.env.BOT_TOKEN}/`;
      const sent = await fetch(base + "sendMessage", {
        method: "POST", headers: { "content-type": "application/json" },
        body: json({ chat_id: row.chat_id, text: "🏆 برنده Arena!\n\n🎉 " + winnerName + " برنده این دور شد!\n\n🏟️ پخش زنده بازی به پایان رسید." })
      });
      const data = await sent.json();
      if (!data.ok) throw new Error(data.description || "Telegram send failed");
      await fetch(base + "pinChatMessage", {
        method: "POST", headers: { "content-type": "application/json" },
        body: json({ chat_id: row.chat_id, message_id: data.result.message_id, disable_notification: true })
      }).catch(() => {});
      await this.env.DB.prepare("UPDATE arena_sessions SET winner_notified=1 WHERE id=?").bind(row.id).run();
    } catch (error) {
      await this.env.DB.prepare("UPDATE arena_sessions SET winner_notified=0 WHERE id=? AND winner_notified=-1").bind(row.id).run();
      console.log("Arena winner notification failed", error?.message || String(error));
    }
  }

  async broadcast(payload) {
    for (const socket of this.sockets.keys()) this.send(socket, payload);
  }

  parse(value, fallback) {
    try { return JSON.parse(value || ""); } catch { return fallback; }
  }
}
