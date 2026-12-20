import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
const start = source.indexOf("  // Claim due messages atomically");
const end = source.indexOf("  // Filter daily reports", start);
assert.ok(start >= 0 && end > start, "scheduled message delivery block must exist");
const block = source.slice(start, end);

assert.match(block, /claimed_at IS NULL OR claimed_at<=\?/u, "stale claims must be eligible for retry");
assert.match(block, /UPDATE scheduled_messages SET claimed_at=\?/u, "messages must be claimed before sending");
assert.match(block, /await send\(env,item\.chat_id,item\.text\);[\s\S]*?DELETE FROM scheduled_messages/u, "successful sends must be removed");
assert.match(block, /catch\(e\)[\s\S]*?UPDATE scheduled_messages SET claimed_at=NULL/u, "failed sends must be released for retry");
assert.ok(!/DELETE FROM scheduled_messages/.test(block.slice(block.indexOf("catch(e)"))), "failed sends must not be deleted");

console.log("scheduled message retry tests passed");
