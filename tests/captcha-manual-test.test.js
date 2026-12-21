import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

assert.match(source, /const captchaTest = fallback\.match\(/, "Persian test command should be parsed");
assert.match(source, /if \(captchaTest && \(hasReply \|\| captchaTest\[1\]\)\).*name: "captcha", args: "test"/, "Persian command should accept a reply or @username target");
assert.match(source, /"setwelcomephoto".*"captcha"/s, "captcha test should accept arguments in the generic command parser");
assert.match(source, /cmd\.name==="captcha" && args\[0\]==="test"/, "manual captcha test handler should exist");
assert.match(source, /msg\.reply_to_message\?\.from \|\| \(mentionedUsername\(msg\) \? u : null\)/, "manual captcha test should resolve @username targets");
assert.match(source, /test کپچا @username/, "manual captcha test should explain @username usage");
assert.match(source, /getChatMember.*target\.id/s, "manual test should validate target membership");
assert.match(source, /challengeNewMember\(env,chatId,member\.user\|\|target,cfg,\{manualTest:true\}\)/, "manual test should mark its CAPTCHA challenge as a test");
assert.match(source, /is_manual_test INTEGER NOT NULL DEFAULT 0/, "pending CAPTCHA rows should distinguish manual tests");
assert.match(source, /if \(!Number\(row\.is_manual_test\|\|0\) && cfg\.welcome!==false\)/, "manual CAPTCHA completion must not send a welcome message");
assert.match(source, /DELETE FROM captcha_pending WHERE chat_id=\? AND user_id=\?/, "new challenges should invalidate prior pending tokens");

console.log("manual captcha test command tests passed");

assert.match(source, /msg\.chat\.type!=="supergroup"/, "manual CAPTCHA tests should reject basic groups that Telegram cannot restrict");
assert.match(source, /getChatMember.*bot\.id/s, "manual CAPTCHA tests should verify the bot's own membership");
assert.match(source, /botMember\.can_restrict_members!==true/, "manual CAPTCHA tests should require restrict-members permission");

assert.match(source, /text:String\(fruit\.emoji\|\|""\)\+" "\+String\(fruit\.label\|\|fruit\.key\|\|"گزینه"\)/, "fruit CAPTCHA buttons must retain a non-empty text label after premium emoji conversion");
