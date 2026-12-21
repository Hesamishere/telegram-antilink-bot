import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

assert.match(source, /clearmutes: \["پاکسازی_سکوت","پاکسازی_لیست_سکوت","حذف_سکوت"\]/, "mute-list cleanup aliases should be registered");
assert.match(source, /clearbans: \["پاکسازی_بن","پاکسازی_لیست_بن","حذف_بن"\]/, "ban-list cleanup aliases should be registered");
assert.ok(source.includes("(?:لیست[ _]+)?(?:سکوت|میوت)"), "Persian mute-list and delete-mute commands should be parsed");
assert.ok(source.includes("(?:لیست[ _]+)?بن"), "Persian multi-word ban-list command should be parsed");
assert.match(source, /"clearmutes","clearbans"/, "both cleanup commands should be registered as admin commands");
assert.match(source, /case "clearmutes":/, "mute-list cleanup handler should exist");
assert.match(source, /case "clearbans":/, "ban-list cleanup handler should exist");
assert.match(source, /kind='mute' AND active=1/, "mute cleanup should target active mute records only");
assert.match(source, /kind='ban' AND active=1/, "ban cleanup should target active ban records only");
assert.match(source, /unbanChatMember.*only_if_banned:true/s, "ban cleanup should remove Telegram bans");
assert.match(source, /restrictChatMember.*FULL_PERMISSIONS/s, "mute cleanup should restore full permissions");

console.log("moderation list cleanup command tests passed");
