import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("  const dueDeletes=");
const end = source.indexOf("  await env.DB.prepare(\"UPDATE moderation_records", start);
assert.ok(start >= 0 && end > start, "automatic deletion worker block must exist");
const block = source.slice(start, end);

assert.match(block, /claimed_at IS NULL OR claimed_at<=\?/u, "stale delete claims must be recoverable");
assert.match(block, /UPDATE auto_delete_messages SET claimed_at=\?/u, "delete jobs must be claimed atomically");
assert.match(block, /await tg\(env,"deleteMessage"/u, "Telegram deletion must be attempted");
assert.match(block, /attempts>=5/u, "permanent failures must eventually stop retrying");
assert.match(block, /SET attempts=\?,delete_at=\?,claimed_at=NULL/u, "transient failures must be rescheduled");
assert.match(block, /if\(attempts>=5\)[\s\S]*?DELETE FROM auto_delete_messages[\s\S]*?else[\s\S]*?SET attempts=\?,delete_at=\?,claimed_at=NULL/u, "only exhausted failures may be discarded; other failures must retry");

console.log("automatic message deletion retry tests passed");
