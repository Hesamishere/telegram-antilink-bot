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
assert.equal(buttons[2].style, "primary");
assert.equal(buttons[3].style, "primary");
assert.equal(buttons[4].style, "danger");
assert.equal(buttons[5].style, "danger");

const management = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "خوش آمدگویی (فعال)", callback_data: "p:toggle:welcome" },
  { text: "قفل لینک (خاموش)", callback_data: "p:toggle:links" },
  { text: "‹ بازگشت به داشبورد", callback_data: "p:home" },
  { text: "بستن پنل", callback_data: "p:close" }
]] } });
const managementButtons = management.reply_markup.inline_keyboard[0];
assert.equal(managementButtons[0].style, "success");
assert.equal(managementButtons[1].style, "danger");
assert.equal(managementButtons[2].style, "primary");
assert.equal(managementButtons[3].style, "danger");

const games = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "Spin", callback_data: "game:spin" },
  { text: "Arena", callback_data: "game:arena" },
  { text: "کوییز", callback_data: "game:quiz" },
  { text: "‹ بازگشت به داشبورد", callback_data: "p:home" },
  { text: "بستن پنل", callback_data: "p:close" }
]] } });
const gameButtons = games.reply_markup.inline_keyboard[0];
assert.equal(gameButtons[0].style, "primary");
assert.equal(gameButtons[1].style, "primary");
assert.equal(gameButtons[2].style, "primary");
assert.equal(gameButtons[3].style, "primary");
assert.equal(gameButtons[4].style, "danger");

const slotButtons = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "🎯 هر ست کامل", callback_data: "p:game:casino:wins:all" },
  { text: "🎰 اسلات", callback_data: "p:game:casino" }
]] } }).reply_markup.inline_keyboard[0];
assert.equal(slotButtons[0].icon_custom_emoji_id, "6287439449664000621");
assert.equal(slotButtons[1].icon_custom_emoji_id, "5235989279024373566");
assert.match(slotButtons[0].text, /🎯/u);
assert.match(slotButtons[1].text, /🎰/u);

console.log("inline keyboard semantic-color tests passed");
