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
const buttons = result.reply_markup.inline_keyboard.flat();
assert.equal(buttons[0].style, "success");
assert.equal(buttons[1].style, "danger");
assert.equal(buttons[2].style, undefined);
assert.equal(buttons[3].style, "primary");
assert.equal(buttons[4].style, "danger");
assert.equal(buttons[5].style, "danger");

const noDuplicateEmoji = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "🟢 قابلیت روشن", callback_data: "p:toggle:welcome" },
  { text: "➡️ بازگشت", callback_data: "p:home" },
  { text: "📁 پوشه‌ها", callback_data: "p:folder:general" }
]] } }).reply_markup.inline_keyboard.flat();
assert.equal(noDuplicateEmoji[0].icon_custom_emoji_id, "5416081784641168838");
assert.equal(noDuplicateEmoji[0].text.replaceAll("\u200F", ""), "قابلیت روشن");
assert.equal(noDuplicateEmoji[1].icon_custom_emoji_id, "5416117059207572332");
assert.equal(noDuplicateEmoji[1].text.replaceAll("\u200F", ""), "بازگشت");
assert.equal(noDuplicateEmoji[2].icon_custom_emoji_id, undefined); // No folder glyph is registered in the current premium pack.
assert.equal(noDuplicateEmoji[2].text.replaceAll("\u200F", ""), "📁 پوشه‌ها"); // This glyph has no registered premium ID yet.

const management = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "خوش آمدگویی (فعال)", callback_data: "p:toggle:welcome" },
  { text: "قفل لینک (خاموش)", callback_data: "p:toggle:links" },
  { text: "‹ بازگشت به داشبورد", callback_data: "p:home" },
  { text: "بستن پنل", callback_data: "p:close" }
]] } });
const managementButtons = management.reply_markup.inline_keyboard.flat();
assert.equal(managementButtons[0].style, "success");
assert.equal(managementButtons[1].style, "danger");
assert.equal(managementButtons[2].style, undefined);
assert.equal(managementButtons[3].style, "danger");

const games = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "Spin", callback_data: "game:spin" },
  { text: "Arena", callback_data: "game:arena" },
  { text: "کوییز", callback_data: "game:quiz" },
  { text: "‹ بازگشت به داشبورد", callback_data: "p:home" },
  { text: "بستن پنل", callback_data: "p:close" }
]] } });
const gameButtons = games.reply_markup.inline_keyboard.flat();
assert.equal(gameButtons[0].style, "primary");
assert.equal(gameButtons[1].style, "primary");
assert.equal(gameButtons[2].style, "primary");
assert.equal(gameButtons[3].style, undefined);
assert.equal(gameButtons[4].style, "danger");

const mobileLayout = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "گزینه کوتاه", callback_data: "short:a" },
  { text: "توضیحات طولانی‌تر از عرض مناسب دکمه در موبایل", callback_data: "long:a" },
  { text: "گزینه دوم", callback_data: "short:b" },
  { text: "بازگشت", callback_data: "p:home" },
  { text: "بستن پنل", callback_data: "p:close" }
]] } }).reply_markup.inline_keyboard;
assert.deepEqual(mobileLayout.map(row => row.map(button => button.callback_data)), [
  ["short:a"],
  ["long:a"],
  ["short:b"],
  ["p:home"],
  ["p:close"]
]);
assert.equal(mobileLayout[3][0].style, undefined);
assert.equal(mobileLayout[4][0].style, "danger");

const slotButtons = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "🎰 شروع مسابقه", callback_data: "casino:start" },
  { text: "🎰 توقف مسابقه", callback_data: "casino:stop" }
]] } }).reply_markup.inline_keyboard[0];
assert.equal(slotButtons[0].icon_custom_emoji_id, "5235989279024373566");
assert.equal(slotButtons[1].icon_custom_emoji_id, "5235989279024373566");
assert.equal(slotButtons[0].text.replaceAll("\u200F", ""), "شروع مسابقه");
assert.equal(slotButtons[1].text.replaceAll("\u200F", ""), "توقف مسابقه");
assert.doesNotMatch(slotButtons[0].text, /🎰/u);
assert.doesNotMatch(slotButtons[1].text, /🎰/u);


const slotSetupButtons = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [
  [
    { text: "🎯 هر ست کامل", callback_data: "p:game:casino:wins:all" },
    { text: "7️⃣ ست 777", callback_data: "p:game:casino:wins:777" }
  ],
  [
    { text: "🍋 ست لیمو", callback_data: "p:game:casino:wins:lemon" },
    { text: "🍇 ست انگور", callback_data: "p:game:casino:wins:grape" }
  ],
  [{ text: "🟫 ست BAR", callback_data: "p:game:casino:wins:bar" }]
] } }).reply_markup.inline_keyboard;
assert.ok(slotSetupButtons[0][0].icon_custom_emoji_id, "full-set button should receive a premium icon");
assert.ok(slotSetupButtons[0][1].icon_custom_emoji_id, "777 button should receive a premium icon");
assert.doesNotMatch(slotSetupButtons[0][0].text, /🎯/u);
assert.doesNotMatch(slotSetupButtons[0][1].text, /7️⃣/u);

const stableStatusColors = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "روشن · خاموش کن", callback_data: "p:toggle:welcome", style: "success" },
  { text: "خاموش · روشن کن", callback_data: "p:toggle:antilink", style: "danger" },
  { text: "قانون غیرفعال", callback_data: "nsfw:rule:toggle:1", style: "danger" }
]] } }).reply_markup.inline_keyboard.flat();
assert.equal(stableStatusColors[0].style, "success", "the action phrase must not turn an enabled button red");
assert.equal(stableStatusColors[1].style, "danger");
assert.equal(stableStatusColors[2].style, "danger");

const inferredStatusColors = applyCustomEmojiPayload("sendMessage", { reply_markup: { inline_keyboard: [[
  { text: "قابلیت روشن (فعال)", callback_data: "feature:welcome" },
  { text: "قابلیت خاموش (غیرفعال)", callback_data: "feature:antilink" }
]] } }).reply_markup.inline_keyboard.flat();
assert.equal(inferredStatusColors[0].style, "success");
assert.equal(inferredStatusColors[1].style, "danger");

console.log("inline keyboard semantic-color tests passed");
