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
const buttons = result.reply_markup.inline_keyboard[0];
assert.equal(buttons[0].style, undefined);
assert.equal(buttons[1].style, "danger");
assert.equal(buttons[2].style, "primary");
assert.equal(buttons[3].style, undefined);
assert.equal(buttons[4].style, undefined);
assert.equal(buttons[5].style, "danger");
assert.equal(buttons[6].style, "danger");
assert.equal(buttons[7].style, "primary");
assert.equal(buttons[8].style, "success");
assert.equal(buttons[9].style, "danger");
assert.equal(buttons[10].style, undefined);
assert.equal(stripRtl(buttons[0].text), "ثبت تنظیم");
assert.equal(stripRtl(buttons[1].text), "حذف مورد");
assert.equal(stripRtl(buttons[3].text), "💎 انتخاب");
console.log("emoji payload test passed");

await loadCustomEmoji({
  DB: {
    prepare(sql) {
      if (sql.startsWith("CREATE TABLE")) return { run: async () => ({ success: true }) };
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
assert.equal(stripRtl(popup.text), "✅ تنظیم ذخیره شد.");
assert.equal(popup.parse_mode, undefined);

const rtlMessage = applyCustomEmojiPayload("sendMessage", {
  chat_id: 1,
  text: "🎉 نتیجه بازی عالی شد!\n📌 بازیکن: Hesam"
});
assert.equal(rtlMessage.text.split("\n")[0], rtlMark + "🎉 نتیجه بازی عالی شد!" + rtlMark);
assert.equal(rtlMessage.text.split("\n")[1], rtlMark + "📌 بازیکن: Hesam" + rtlMark);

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
assert.equal(rtlEntities.entities[0].offset, 4);
assert.ok(rtlEntities.text.startsWith(rtlMark));
