import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("panel callbacks are serialized per Telegram panel message", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /async function handleFeatureCallbackImpl\(/);
  assert.match(source, /async function handleFeatureCallback\(/);
  assert.match(source, /CREATE TABLE IF NOT EXISTS panel_callback_locks/);
  assert.match(source, /ON CONFLICT\(chat_id,message_id\) DO UPDATE SET lock_id=excluded\.lock_id,locked_at=excluded\.locked_at WHERE panel_callback_locks\.locked_at<=\?/);
  assert.match(source, /پنل در حال به‌روزرسانی است/);
  assert.match(source, /DELETE FROM panel_callback_locks WHERE chat_id=\? AND message_id=\? AND lock_id=\?/);
  assert.match(source, /return await handleFeatureCallbackImpl\(env,\{callback_query:q\},webhookUrl\)/);\n  assert.doesNotMatch(source, /handleFeatureCallback\(env,\{callback_query:q\},webhookUrl\)/);\n  assert.match(source, /callback_data:"p:stats:back"/);\n  assert.match(source, /data==="p:stats:back"[\\s\\S]*?data==="p:stats" \\|\\| data\\.startsWith\\("p:stats:"\\)/);
});
