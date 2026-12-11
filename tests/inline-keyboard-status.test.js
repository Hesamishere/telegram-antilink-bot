import assert from "node:assert/strict";
import { applyCustomEmojiPayload } from "../src/emoji.js";

const payload = {
  reply_markup: { inline_keyboard: [[
    { text: "قابلیت الف (فعال)", callback_data: "p:toggle:antilink", style: "success" },
    { text: "قابلیت ب (خاموش)", callback_data: "p:toggle:antispam", style: "danger" },
    { text: "بازگشت", callback_data: "p:home" },
    { text: "دسته", callback_data: "p:folder:security" },
    { text: "حذف", callback_data: "p:rules:off" }
  ]] }
};
const result = applyCustomEmojiPayload("sendMessage", payload);
const buttons = result.reply_markup.inline_keyboard[0];
assert.equal(buttons[0].style, "success");
assert.equal(buttons[1].style, "danger");
assert.equal(buttons[2].style, undefined);
assert.equal(buttons[3].style, "primary");
assert.equal(buttons[4].style, "danger");
console.log("inline keyboard status-color test passed");
