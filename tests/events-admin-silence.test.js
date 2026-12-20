import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/events.js", import.meta.url), "utf8");

const commandGuard = source.match(/export async function handleEventCommand[\\s\\S]*?\\n}/u)?.[0] || "";
assert.match(commandGuard, /if\\(!isSuperuser\\(msg\\.from\\?\\.id,env\\)\\) return true;/u);
assert.doesNotMatch(commandGuard, /sendMessage/u, "non-superuser commands must not receive a reply");

const callbackGuard = source.match(/export async function handleEventCallback[\\s\\S]*?\\n  await ensureEventTables/u)?.[0] || "";
assert.match(callbackGuard, /if\\(!isSuperuser\\(q\\.from\\?\\.id,env\\)\\) \\{ await tg\\(env,"answerCallbackQuery",\\{callback_query_id:q\\.id\\}\\); return true; \\}/u);
assert.doesNotMatch(callbackGuard, /show_alert|فقط مدیر/u, "unauthorized callbacks must be acknowledged silently");

console.log("countdown admin silence tests passed");
