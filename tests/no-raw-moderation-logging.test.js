import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("image moderation never logs raw model output", async () => {
  const source = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /console\\.log\\(["'`]nsfw model raw output/iu);
});
