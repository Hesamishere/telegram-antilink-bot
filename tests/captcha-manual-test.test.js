import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

assert.match(source, /const captchaTest = fallback\.match\(/, "Persian test command should be parsed");
assert.match(source, /if \(captchaTest && \(hasReply \|\| captchaTest\[1\]\)\).*name: "captcha", args: "test"/, "Persian command should accept a reply or @username target");
assert.match(source, /"setwelcomephoto".*"captcha"/s, "captcha test should accept arguments in the generic command parser");
assert.match(source, /cmd\.name==="captcha" && args\[0\]==="test"/, "manual captcha test handler should exist");
assert.match(source, /msg\.reply_to_message\?\.from \|\| \(mentionedUsername\(msg\) \? u : null\)/, "manual captcha test should resolve @username targets");
assert.match(source, /تست کپچا @username/, "manual captcha test should explain @username usage");
assert.match(source, /getChatMember.*target\.id/s, "manual test should validate target membership");
assert.match(source, /challengeManualCaptcha\(env,chatId,member\.user\|\|target,cfg\)/, "manual test should use the D1-independent CAPTCHA flow");
const manualStart = source.indexOf("async function challengeManualCaptcha");
const manualEnd = source.indexOf("async function challengeNewMember", manualStart);
const manualFlow = manualStart >= 0 && manualEnd > manualStart ? source.slice(manualStart, manualEnd) : "";
assert.ok(manualFlow, "manual CAPTCHA flow should be defined separately");
assert.doesNotMatch(manualFlow, /env\.DB|\baudit\(/, "manual CAPTCHA flow must not write CAPTCHA or audit data to D1");
assert.match(manualFlow, /telegramRequest\(env,"sendMessage"/, "manual CAPTCHA message should bypass D1-backed auto-delete tracking");
assert.match(source, /data\.startsWith\("mt:"\)/, "manual CAPTCHA callbacks should use their own signed callback flow");
assert.match(source, /manualCaptchaSignature\(env,chatId,userId,answer,expires,nonce,choice\)/, "manual CAPTCHA callbacks should be authenticated and bind each choice without a database token");
assert.match(source, /until_date:signed\.expires\+300/, "manual CAPTCHA restrictions should remain active while timeout enforcement runs");
assert.match(source, /kickManualCaptchaUser\(env,chatId,userId,q\.message\.message_id/, "a wrong manual CAPTCHA answer should kick the tested user");
assert.match(source, /manualCaptchaExpiryAction\(env,chatId,user\.id,"schedule"/, "manual CAPTCHA timeout should be scheduled outside D1");


assert.match(source, /DELETE FROM captcha_pending WHERE chat_id=\? AND user_id=\?/, "new challenges should invalidate prior pending tokens");

console.log("manual captcha test command tests passed");

assert.match(source, /msg\.chat\.type!=="supergroup"/, "manual CAPTCHA tests should reject basic groups that Telegram cannot restrict");
assert.match(source, /getChatMember.*bot\.id/s, "manual CAPTCHA tests should verify the bot's own membership");
assert.match(source, /botMember\.can_restrict_members!==true/, "manual CAPTCHA tests should require restrict-members permission");

assert.match(source, /text:String\(fruit\.emoji\|\|""\)\+" "\+String\(fruit\.label\|\|fruit\.key\|\|"گزینه"\)/, "fruit CAPTCHA buttons must retain a non-empty text label after premium emoji conversion");
