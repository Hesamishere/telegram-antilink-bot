import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/events.js", import.meta.url), "utf8");

const commandStart = source.indexOf("export async function handleEventCommand");
const commandEnd = source.indexOf("\n}", commandStart);
const commandGuard = source.slice(commandStart, commandEnd + 2);
assert.ok(commandGuard.includes("if(!isSuperuser(msg.from?.id,env)) return true;"));
assert.ok(!commandGuard.includes("sendMessage"), "non-superuser commands must not receive a reply");

const callbackStart = source.indexOf("export async function handleEventCallback");
const callbackEnd = source.indexOf("\n  await ensureEventTables", callbackStart);
const callbackGuard = source.slice(callbackStart, callbackEnd);
assert.ok(callbackGuard.includes('if(!isSuperuser(q.from?.id,env)) { await tg(env,"answerCallbackQuery",{callback_query_id:q.id}); return true; }'));
assert.ok(!callbackGuard.includes("show_alert"), "unauthorized callbacks must be acknowledged silently");

console.log("countdown admin silence tests passed");
