import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

assert.match(source, /callback_data:"p:captcha:settings"/, "captcha feature should expose its settings panel");
assert.match(source, /\[60,"۱ دقیقه"\].*\[120,"۲ دقیقه"\].*\[300,"۵ دقیقه"\].*\[600,"۱۰ دقیقه"\]/s, "captcha timeout presets should be available");
assert.match(source, /cfg\.captcha_timeout_seconds=value/, "selected timeout should be persisted");
assert.match(source, /cfg\.captcha_failure_action=value/, "selected failure action should be persisted");
assert.match(source, /challengeNewMember\(env,msg\.chat\.id,member,cfg\)/, "join flow should pass group captcha settings");
assert.match(source, /Number\(cfg\.captcha_timeout_seconds\)\|\|300/, "captcha should retain a five-minute default");
assert.match(source, /cfg\.captcha_failure_action==="ban"/, "permanent-ban failure policy should be supported");
assert.match(source, /until_date:now\+60/, "kick policy should preserve the existing temporary-ban/unban behavior");

console.log("captcha settings tests passed");
