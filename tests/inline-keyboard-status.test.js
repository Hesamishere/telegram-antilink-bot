import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyCustomEmojiPayload } from "../src/emoji.js";

const source = readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
assert.match(source, /style:enabled\?"success":"danger"/);
assert.match(source, /style:panelFeatureEnabled\(cfg,feature\)\?"success":"danger"/);

const payload = { reply_markup: { inline_keyboard: [[
  { text: "قابلیت روشن (فعال)", callback_data: "p:toggle:antilink", style: true ? "success" : "danger" },
  { text: "قابلیت خاموش (خاموش)", callback_data: "p:toggle:antispam", style: false ? "success" : "danger" },
  { text: "بازگشت", callback_data: "p:home" },
  { text: "دسته", callback_data: "p:folder:security" },
  { text: "حذف لینک قوانین", callback_data: "p:rules:off" },
  { text: "حذف", callback_data: "media:action:delete" }
]] } };
const result = applyCustomEmojiPayload("sendMessage", payload);
const buttons = result.reply_markup.inline_keyboard[0];
assert.equal(buttons[0].style, "success");
assert.equal(buttons[1].style, "danger");
assert.equal(buttons[2].style, undefined);
assert.equal(buttons[3].style, "primary");
assert.equal(buttons[4].style, "danger");
assert.equal(buttons[5].style, undefined);
console.log("inline keyboard status-color test passed");
