import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ArenaRoom } from "../src/arena-room.js";

const NativeResponse = globalThis.Response;
const NativeWebSocketPair = globalThis.WebSocketPair;
const socketPairs = [];

class TestResponse extends NativeResponse {
  constructor(body, init = {}) {
    if (init.status === 101) {
      super(null, { status: 200, headers: init.headers });
      Object.defineProperty(this, "status", { value: 101, configurable: true });
      this.webSocket = init.webSocket;
      return;
    }
    super(body, init);
  }
}

class MockSocket extends EventTarget {
  constructor() {
    super();
    this.readyState = 1;
    this.peer = null;
    this.received = [];
  }

  accept() {}

  send(data) {
    if (this.readyState !== 1 || !this.peer || this.peer.readyState !== 1) {
      throw new Error("WebSocket is not open");
    }
    const payload = String(data);
    this.peer.received.push(payload);
    const event = new Event("message");
    Object.defineProperty(event, "data", { value: payload });
    this.peer.dispatchEvent(event);
  }

  close() {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
    if (this.peer && this.peer.readyState === 1) {
      this.peer.readyState = 3;
      this.peer.dispatchEvent(new Event("close"));
    }
  }
}

class MockWebSocketPair {
  constructor() {
    const client = new MockSocket();
    const server = new MockSocket();
    client.peer = server;
    server.peer = client;
    socketPairs.push([client, server]);
    return [client, server];
  }
}

beforeEach(() => {
  socketPairs.length = 0;
  globalThis.Response = TestResponse;
  globalThis.WebSocketPair = MockWebSocketPair;
});

afterEach(() => {
  for (const [client] of socketPairs) client.close();
  globalThis.Response = NativeResponse;
  if (NativeWebSocketPair === undefined) delete globalThis.WebSocketPair;
  else globalThis.WebSocketPair = NativeWebSocketPair;
});

function makeRow(overrides = {}) {
  return {
    id: "abc123",
    chat_id: "100",
    creator_id: "42",
    creator_name: "Creator",
    players_json: JSON.stringify([
      { id: "p1", name: "Alpha", points: 30 },
      { id: "p2", name: "Beta", points: 20 }
    ]),
    status: "open",
    state_json: JSON.stringify({ x: 500, y: 500, elapsed: 0, trail: [] }),
    winner_name: null,
    ...overrides
  };
}

class FakeStatement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    if (!this.sql.includes("SELECT * FROM arena_sessions")) {
      throw new Error("Unexpected SELECT in ArenaRoom test");
    }
    return this.db.row ? { ...this.db.row } : null;
  }

  async run() {
    if (this.sql.includes("SET status='running'")) {
      const [startedAt, updatedAt, stateJson, id] = this.values;
      if (!this.db.row || this.db.row.id !== id || this.db.row.status !== "open") {
        return { meta: { changes: 0 } };
      }
      Object.assign(this.db.row, {
        status: "running",
        started_at: startedAt,
        updated_at: updatedAt,
        state_json: stateJson
      });
      return { meta: { changes: 1 } };
    }

    if (this.sql.includes("SET state_json=?,updated_at=?")) {
      const [stateJson, updatedAt, id] = this.values;
      if (!this.db.row || this.db.row.id !== id || this.db.row.status !== "running") {
        return { meta: { changes: 0 } };
      }
      this.db.row.state_json = stateJson;
      this.db.row.updated_at = updatedAt;
      return { meta: { changes: 1 } };
    }

    throw new Error("Unexpected write in ArenaRoom test");
  }
}

class FakeDatabase {
  constructor(row) {
    this.row = row ? structuredClone(row) : null;
  }

  prepare(sql) {
    return new FakeStatement(this, sql);
  }
}

function createRoom(row = makeRow()) {
  const storage = {
    values: new Map(),
    alarmAt: null,
    async get(key) {
      return this.values.get(key);
    },
    async put(key, value) {
      this.values.set(key, structuredClone(value));
    },
    async delete(key) {
      this.values.delete(key);
    },
    async setAlarm(timestamp) {
      this.alarmAt = timestamp;
    }
  };
  const state = { storage };
  const db = new FakeDatabase(row);
  const room = new ArenaRoom(state, { DB: db });
  return { room, db, state };
}

function makeRequest({
  id = "abc123",
  userId = "42",
  websocket = true,
  path = "/api/arena/live"
} = {}) {
  const url = new URL(path, "https://worker.test");
  if (id !== null) url.searchParams.set("id", id);

  const headers = new Headers();
  if (websocket) headers.set("Upgrade", "websocket");
  if (userId !== null) headers.set("X-Arena-User-Id", userId);
  return new Request(url, { headers });
}

function readMessages(socket) {
  return socket.received.map(message => JSON.parse(message));
}

function settle() {
  return new Promise(resolve => setImmediate(resolve));
}

test("rejects missing connection data, unknown sessions, and channel-owned sessions", async () => {
  const { room, db } = createRoom();

  assert.equal((await room.fetch(makeRequest({ id: null }))).status, 401);
  assert.equal((await room.fetch(makeRequest({ userId: null }))).status, 401);

  db.row = null;
  assert.equal((await room.fetch(makeRequest())).status, 404);

  const channelRoom = createRoom(makeRow({ creator_id: "0" })).room;
  assert.equal((await channelRoom.fetch(makeRequest())).status, 403);
});

test("accepts a WebSocket and sends the current Arena snapshot", async () => {
  const { room } = createRoom();
  const response = await room.fetch(makeRequest());

  assert.equal(response.status, 101);
  assert.ok(response.webSocket instanceof MockSocket);

  const [snapshot] = readMessages(response.webSocket);
  assert.equal(snapshot.type, "snapshot");
  assert.equal(snapshot.status, "open");
  assert.equal(snapshot.state.x, 500);
  assert.equal(snapshot.state.y, 500);
  assert.equal(snapshot.players.length, 2);
});

test("does not allow a non-creator to start the Arena", async () => {
  const { room, db } = createRoom();
  const response = await room.fetch(makeRequest({ userId: "99" }));

  response.webSocket.send(JSON.stringify({ type: "start" }));
  await settle();

  assert.equal(db.row.status, "open");
  const error = readMessages(response.webSocket).find(message => message.type === "error");
  assert.ok(error);
  assert.match(error.message, /سازنده/);
});

test("requires at least two players before starting", async () => {
  const { room, db } = createRoom(makeRow({ players_json: "[]" }));
  const response = await room.fetch(makeRequest());

  response.webSocket.send(JSON.stringify({ type: "start" }));
  await settle();

  assert.equal(db.row.status, "open");
  const error = readMessages(response.webSocket).find(message => message.type === "error");
  assert.ok(error);
  assert.match(error.message, /حداقل دو پلیر/);
});

test("allows the creator to start once and persists the running game", async () => {
  const { room, db, state } = createRoom();
  const response = await room.fetch(makeRequest());

  response.webSocket.send(JSON.stringify({ type: "start" }));
  await settle();

  assert.equal(db.row.status, "running");
  assert.ok(db.row.started_at);
  const storedGame = await state.storage.get("game");
  assert.equal(storedGame.id, "abc123");
  assert.equal(storedGame.players.length, 2);

  const runningSnapshot = readMessages(response.webSocket).find(
    message => message.type === "snapshot" && message.status === "running"
  );
  assert.ok(runningSnapshot);
  assert.equal(runningSnapshot.state.x, 500);

  response.webSocket.send(JSON.stringify({ type: "start" }));
  await settle();
  const errors = readMessages(response.webSocket).filter(message => message.type === "error");
  assert.ok(errors.some(message => /قبلاً شروع/.test(message.message)));
});

test("restricts the refresh endpoint to the creator and broadcasts a snapshot", async () => {
  const { room } = createRoom();
  const socketResponse = await room.fetch(makeRequest());
  const socket = socketResponse.webSocket;

  const refresh = await room.fetch(makeRequest({
    userId: "42",
    websocket: false,
    path: "/refresh"
  }));
  assert.equal(refresh.status, 200);
  assert.equal(await refresh.text(), "OK");
  assert.equal(readMessages(socket).length, 2);

  const denied = await room.fetch(makeRequest({
    userId: "99",
    websocket: false,
    path: "/refresh"
  }));
  assert.equal(denied.status, 403);
});

test("continues the saved game through the alarm when no viewers are connected", async () => {
  const runningRow = makeRow({ status: "running" });
  const { room, db, state } = createRoom(runningRow);
  await state.storage.put("game", {
    id: "abc123",
    x: 500,
    y: 500,
    vx: 100,
    vy: 0,
    elapsed: 0,
    lastTick: Date.now() - 250,
    trail: [],
    players: JSON.parse(runningRow.players_json)
  });

  await room.alarm();

  const persisted = JSON.parse(db.row.state_json);
  assert.ok(persisted.x > 500);
  assert.ok(state.storage.alarmAt > Date.now());
});

test("splits the Arena territory without losing or creating area", () => {
  const room = new ArenaRoom({}, {});
  const areas = room.territories([
    { name: "Alpha", points: 30 },
    { name: "Beta", points: 20 },
    { name: "Ignored", points: 0 }
  ]);

  assert.equal(areas.length, 2);
  assert.deepEqual(areas.map(area => area.p.name), ["Alpha", "Beta"]);
  const totalArea = areas.reduce((total, area) => total + area.w * area.h, 0);
  assert.equal(totalArea, 1_000_000);
});
