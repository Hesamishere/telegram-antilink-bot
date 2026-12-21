import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("image moderation never logs raw model output", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /console\\.log\\(["'`]nsfw model raw output/iu);
});

test("spam duplicate detection stores a digest instead of message text", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(source, /crypto\\.subtle\\.digest\\(["\x27]SHA-256["\x27]/u);
  assert.match(source, /bodyHash/);
  assert.doesNotMatch(source, /INSERT INTO spam_events\\([^)]*\\) VALUES\\(\\?,\\?,\\?,\\?\\)\\.bind\\(String\\(msg\\.chat\\.id\\),String\\(msg\\.from\\.id\\),body,/u);
});
