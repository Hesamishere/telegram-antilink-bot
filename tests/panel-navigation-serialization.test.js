import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("panel callbacks run without stale per-message locks", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /async function handleFeatureCallbackImpl\(/);
  assert.match(source, /async function handleFeatureCallback\(/);
  assert.match(source, /return handleFeatureCallbackImpl\(env,update,webhookUrl\)/);
  assert.doesNotMatch(source, /async function handleFeatureCallback\(env,update,webhookUrl\)\s*\{[\s\S]*?CREATE TABLE IF NOT EXISTS panel_callback_locks/);
  assert.doesNotMatch(source, /پنل در حال به‌روزرسانی است/);
  assert.match(source, /callback_data:"p:stats:back"/);
  assert.match(source, /data==="p:stats:back"[\s\S]*?data==="p:stats" \|\| data\.startsWith\("p:stats:"\)/);
});
