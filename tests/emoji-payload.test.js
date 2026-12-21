import assert from "node:assert/strict";
import { applyCustomEmojiPayload, loadCustomEmoji } from "../src/emoji.js";

const rtlMark = "\u200F";
const stripRtl = (value) => value.replaceAll(rtlMark, "");

const payload = { chat_id: 1, reply_markup: { inline_keyboard: [[
  { text: "✅ ثبت تنظیم", callback_data: "menu:save" },
  { text: "❌ حذف مورد", callback_data: "item:delete" },
  { text: "🔄 بازگشت", callback_data: "menu:back" },
  { text: "💎 انتخاب", callback_data: "sudo:emoji:pick:test" },
  { text: "🌐 وب‌سایت", url: "https://example.com" },
  { text: "دکمه با رنگ قبلی", callback_data: "x", style: "danger" },
  { text: "بستن پنل", callback_data: "p:close", style: "danger" },
  { text: "🎡 Spin", callback_data: "p:game:spin" },
  { text: "قابلیت فعال", callback_data: "feature:on" },
  { text: "قابلیت غیرفعال", callback_data: "feature:off" },
  { text: "‹ جزئیات", callback_data: "p:details" }
]] } };
const result = applyCustomEmojiPayload("sendMessage", payload);
const buttons = result.reply_markup.inline_keyboard.flat();
assert.equal(buttons[0].style, undefined);
assert.equal(buttons[1].style, "danger");
assert.equal(buttons[2].style, undefined); // Back buttons are intentionally transparent.
assert.equal(buttons[3].style, undefined);
assert.equal(buttons[4].style, undefined);
assert.equal(buttons[5].style, "danger");
assert.equal(buttons[6].style, "danger");
assert.equal(buttons[7].style, "primary");
assert.equal(buttons[8].style, "success");
assert.equal(buttons[9].style, "danger");
assert.equal(buttons[10].style, "primary");
assert.equal(stripRtl(buttons[0].text), "ثبت تنظیم");
assert.equal(stripRtl(buttons[1].text), "حذف مورد");
assert.equal(stripRtl(buttons[3].text), "انتخاب");
assert.equal(buttons[3].icon_custom_emoji_id, "5427168083074628963");
console.log("emoji payload test passed");

await loadCustomEmoji({
  DB: {
    prepare(sql) {
      if (sql.startsWith("CREATE TABLE")) return { run: async () => ({ success: true }) };
      if (sql.includes("SELECT fallback FROM premium_emoji_disabled")) return { all: async () => ({ results: [] }) };
      if (sql.includes("SELECT fallback, emoji_id")) return {
        all: async () => ({ results: [
          { fallback: "🟢", emoji_id: "premium-green-id" },
          { fallback: "🔴", emoji_id: "premium-red-id" },
        ] })
      };
      throw new Error("Unexpected test SQL: " + sql);
    }
  }
}, { force: true });

const premiumStatus = applyCustomEmojiPayload("sendMessage", {
  reply_markup: { inline_keyboard: [[
    { text: "قابلیت فعال", callback_data: "feature:on" },
    { text: "قابلیت غیرفعال", callback_data: "feature:off" },
  ]] }
}).reply_markup.inline_keyboard[0];
assert.equal(premiumStatus[0].icon_custom_emoji_id, "premium-green-id");
assert.equal(premiumStatus[1].icon_custom_emoji_id, "premium-red-id");


const popup = applyCustomEmojiPayload("answerCallbackQuery", {
  callback_query_id: "1",
  text: "تنظیم ذخیره شد."
});
// Popups are sent exactly as written: no keyword-based emoji prefix.
assert.equal(stripRtl(popup.text), "تنظیم ذخیره شد.");
assert.equal(popup.parse_mode, undefined);

const rtlMessage = applyCustomEmojiPayload("sendMessage", {
  chat_id: 1,
  text: "🎉 نتیجه بازی عالی شد!\n📌 بازیکن: Hesam"
});
assert.equal(rtlMessage.parse_mode, "HTML");
assert.equal(rtlMessage.text.split("\n")[0], rtlMark + '<tg-emoji emoji-id="5461151367559141950">🎉</tg-emoji> نتیجه بازی عالی شد!' + rtlMark);
assert.equal(rtlMessage.text.split("\n")[1], rtlMark + '<tg-emoji emoji-id="5397782960512444700">📌</tg-emoji> بازیکن: Hesam' + rtlMark);

const rtlButtons = applyCustomEmojiPayload("editMessageText", {
  text: "پنل مدیریت",
  reply_markup: { inline_keyboard: [[{ text: "⚙️ تنظیمات گروه", callback_data: "settings" }]] }
});
assert.ok(rtlButtons.text.startsWith(rtlMark));
assert.ok(rtlButtons.reply_markup.inline_keyboard[0][0].text.startsWith(rtlMark));

const rtlPopup = applyCustomEmojiPayload("answerCallbackQuery", {
  callback_query_id: "2",
  text: "تنظیم ذخیره شد."
});
assert.ok(rtlPopup.text.startsWith(rtlMark));

const rtlEntities = applyCustomEmojiPayload("sendMessage", {
  text: "🎉 سلام",
  entities: [{ type: "bold", offset: 3, length: 4 }]
});
const rtlBoldEntity = rtlEntities.entities.find(entity => entity.type === "bold");
const rtlCustomEmojiEntity = rtlEntities.entities.find(entity =>
  entity.type === "custom_emoji" && entity.custom_emoji_id === "5461151367559141950"
);
assert.ok(rtlBoldEntity, "existing bold entity should be preserved");
assert.equal(rtlBoldEntity.offset, 4);
assert.ok(rtlCustomEmojiEntity, "registered emoji should receive a custom_emoji entity");
assert.equal(rtlCustomEmojiEntity.offset, 1);
assert.ok(rtlEntities.text.startsWith(rtlMark));


const entityPayload = applyCustomEmojiPayload("sendMessage", {
  text: "تنظیمات 🎰 حذف خودکار",
  entities: [{ type: "bold", offset: 0, length: 8 }]
});
const controlOffset = entityPayload.text.indexOf("🎰");
const controlEntity = entityPayload.entities.find(entity =>
  entity.type === "custom_emoji" && entity.custom_emoji_id === "5235989279024373566"
);
assert.ok(controlEntity, "registered custom emoji should be added alongside existing entities");
assert.equal(controlEntity.offset, controlOffset);
assert.equal(controlEntity.length, "🎰".length);
assert.equal(entityPayload.entities.some(entity => entity.type === "bold"), true);

const captionEntityPayload = applyCustomEmojiPayload("sendPhoto", {
  caption: "تنظیمات 🎰",
  caption_entities: [{ type: "italic", offset: 0, length: 8 }]
});
assert.ok(captionEntityPayload.caption_entities.some(entity =>
  entity.type === "custom_emoji" && entity.custom_emoji_id === "5235989279024373566"
), "caption custom emoji should be preserved alongside caption entities");

// A warning sign that cannot become the button's premium icon must not stay behind as plain text.
const warnButtons = applyCustomEmojiPayload("editMessageReplyMarkup", {
  chat_id: 1,
  message_id: 1,
  reply_markup: { inline_keyboard: [[
    { text: "\u2696\uFE0F \u062C\u0631\u06CC\u0645\u0647: \u26A0\uFE0F \u062B\u0628\u062A \u0627\u062E\u0637\u0627\u0631", callback_data: "p:punish:antilink" },
    { text: "\u26A0\uFE0F \u062A\u0623\u06CC\u06CC\u062F \u0628\u0646", callback_data: "b:yes:1" },
  ]] },
}).reply_markup.inline_keyboard.flat();
for (const button of warnButtons) assert.ok(!/\u26A0/u.test(button.text), "plain warning sign left in button: " + button.text);
assert.ok(warnButtons[1].icon_custom_emoji_id, "a lone warning sign should still become the premium icon");
console.log("inline warning emoji test passed");
