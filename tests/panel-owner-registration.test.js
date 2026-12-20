import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("standalone lock panel records its owner for callback authorization", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const start = source.indexOf('case "locks": {');
  const end = source.indexOf('case "nsfw":', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const branch = source.slice(start, end);
  assert.match(branch, /INSERT OR REPLACE INTO panel_owners/);
  assert.match(branch, /String\(msg\.from\.id\)/);
  assert.match(branch, /String\(sent\.message_id\)/);
});