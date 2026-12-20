import assert from "node:assert/strict";
import { telegramRequest } from "../src/telegram.js";

const originalFetch = globalThis.fetch;
let captured;
globalThis.fetch = async (url, init) => {
  captured = { url: String(url), init };
  return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), {
    status: 200,
    headers: { "content-type": "application/json" }
  });
};

try {
  const form = new FormData();
  form.set("chat_id", "123");
  form.set("document", new Blob(["hello"], { type: "text/plain" }), "test.txt");
  form.set("caption", "⚙️ تنظیمات");
  const result = await telegramRequest({ BOT_TOKEN: "test-token" }, "sendDocument", form);
  assert.equal(result.message_id, 42);
  assert.ok(captured.init.body instanceof FormData);
  assert.equal(captured.init.body.get("parse_mode"), "HTML");
  const caption = captured.init.body.get("caption").replaceAll("\u200F", "");
  assert.match(caption, /<tg-emoji emoji-id="5341715473882955310">⚙️<\/tg-emoji> تنظیمات/);
  assert.equal(caption, '<tg-emoji emoji-id="5341715473882955310">⚙️</tg-emoji> تنظیمات');
  assert.ok(captured.init.body.get("document") instanceof Blob);
} finally {
  globalThis.fetch = originalFetch;
}

console.log("telegram transport test passed");
