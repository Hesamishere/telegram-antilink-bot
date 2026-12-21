import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("image moderation never logs raw model output", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.equal(source.includes('console.log("nsfw model raw output'), false);
});

test("spam duplicate detection stores a digest instead of message text", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.ok(source.includes('crypto.subtle.digest("SHA-256"'));
  assert.ok(source.includes('.bind(bodyHash,String(msg.chat.id),String(msg.from.id),now-windowSeconds)'));
  assert.ok(source.includes('.bind(String(msg.chat.id),String(msg.from.id),bodyHash,now)'));
  assert.equal(source.includes('.bind(String(msg.chat.id),String(msg.from.id),body,now)'), false);
});
