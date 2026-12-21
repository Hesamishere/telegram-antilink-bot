import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

assert.match(source, /const captchaTest = fallback\.match\(/, "Persian test command should be parsed");
assert.match(source, /if \(captchaTest && hasReply\).*name: "captcha", args: "test"/, "Persian command should require a reply and map to captcha test");
assert.match(source, /"setwelcomephoto".*"captcha"/s, "captcha test should accept arguments in the generic command parser");
assert.match(source, /cmd\.name==="captcha" && args\[0\]==="test"/, "manual captcha test handler should exist");
assert.match(source, /getChatMember.*target\.id/s, "manual test should validate target membership");
assert.match(source, /challengeNewMember\(env,chatId,member\.user\|\|target,cfg\)/, "manual test should reuse the group's captcha configuration");
assert.match(source, /DELETE FROM captcha_pending WHERE chat_id=\? AND user_id=\?/, "new challenges should invalidate prior pending tokens");

console.log("manual captcha test command tests passed");

assert.match(source, /msg\.chat\.type!=="supergroup"/, "manual CAPTCHA tests should reject basic groups that Telegram cannot restrict");
assert.match(source, /getChatMember.*bot\.id/s, "manual CAPTCHA tests should verify the bot's own membership");
assert.match(source, /botMember\.can_restrict_members!==true/, "manual CAPTCHA tests should require restrict-members permission");
