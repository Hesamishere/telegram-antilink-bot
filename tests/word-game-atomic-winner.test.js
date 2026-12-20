import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("word game winner atomically claims the exact active word", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const blockStart = source.indexOf('const game=await env.DB.prepare("SELECT word FROM active_word_games');
  const blockEnd = source.indexOf("if (msg.new_chat_members)", blockStart);
  assert.notEqual(blockStart, -1);
  assert.notEqual(blockEnd, -1);
  const block = source.slice(blockStart, blockEnd);
  assert.match(block, /DELETE FROM active_word_games WHERE chat_id=\? AND word=\?/);
  assert.match(block, /claimed\.meta\?\.changes/);
  assert.doesNotMatch(block, /DELETE FROM active_word_games WHERE chat_id=\?["']/);
});