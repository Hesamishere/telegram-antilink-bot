import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");

assert.match(source, /callback_data:"p:captcha:settings"/, "captcha feature should expose its settings panel");
assert.match(source, /\[60,"۱ دقیقه"\].*\[120,"۲ دقیقه"\].*\[300,"۵ دقیقه"\].*\[600,"۱۰ دقیقه"\]/s, "captcha timeout presets should be available");
assert.match(source, /cfg\.captcha_timeout_seconds=value/, "selected timeout should be persisted");
assert.match(source, /cfg\.captcha_failure_action=value/, "selected failure action should be persisted");
assert.match(source, /challengeNewMember\(env,msg\.chat\.id,member,cfg,\{messageCheck:cfg\.captcha_message_gate===true\}\)/, "join flow should pass group captcha settings");
assert.match(source, /Number\(cfg\.captcha_timeout_seconds\)\|\|300/, "captcha should retain a five-minute default");
assert.match(source, /cfg\.captcha_failure_action==="ban"/, "permanent-ban failure policy should be supported");
assert.match(source, /until_date:now\+60/, "kick policy should preserve the existing temporary-ban/unban behavior");

console.log("captcha settings tests passed");

assert.match(source, /p:captcha:messagegate/, "captcha settings should expose first-message verification");
assert.match(source, /captcha_message_verified/, "first-message captcha verification should be stored");
assert.match(source, /is_message_check=1/, "disabling first-message captcha should clear only its pending challenges");
assert.match(source, /messageCheck:true/, "first-message flow should tag its pending challenge");

assert.match(source, /messageGateOnly:true/, "first-message challenge should not override existing member permissions");
assert.match(source, /is_message_gate_only=1/, "disabling first-message captcha should only remove gate-only pending challenges");
