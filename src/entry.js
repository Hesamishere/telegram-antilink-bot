// Entry wrapper: slot game + sudo premium-emoji panel + existing AntiLink worker.
import worker from "./index.js";
import { handleSlotUpdate } from "./slot.js";
import { loadCustomEmoji } from "./emoji.js";
import { handleEmojiPanelCallback, handleEmojiPanelMessage } from "./emojipanel.js";

// Keep in sync with SUPERUSER_IDS in index.js.
const SUDO_IDS = new Set(["6560363545"]);
const isSudo = (userId) => SUDO_IDS.has(String(userId));

// Returns true when the update belongs to the premium-emoji panel and was fully handled here.
async function handleEmojiPanelUpdate(env, update) {
  const query = update?.callback_query;
  if (query && String(query.data || "").startsWith("sudo:emoji")) {
    try { await handleEmojiPanelCallback(env, query, isSudo(query.from?.id)); }
    catch (error) { console.log("emoji panel callback error", error?.stack || error?.message || String(error)); }
    return true;
  }
  const message = update?.message;
  if (message?.chat?.type === "private" && message.from && isSudo(message.from.id)) {
    try { return await handleEmojiPanelMessage(env, message, true); }
    catch (error) { console.log("emoji panel message error", error?.stack || error?.message || String(error)); return true; }
  }
  return false;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");

    // Refresh panel-registered premium emoji (cached ~30s) so every module's tg() helper sees them.
    await loadCustomEmoji(env);

    // The AntiLink bot's existing Telegram webhook endpoint is /webhook.
    if (
      request.method === "POST" &&
      url.pathname === "/webhook" &&
      env.WEBHOOK_SECRET &&
      secret === env.WEBHOOK_SECRET
    ) {
      try {
        const update = await request.clone().json();
        if (await handleEmojiPanelUpdate(env, update)) {
          return new Response("ok");
        }
        if (update?.message) {
          ctx.waitUntil(
            handleSlotUpdate(env, update.message).catch((error) =>
              console.log("slot handler error", error?.stack || error?.message || String(error))
            )
          );
        }
      } catch (error) {
        console.log("slot update parse error", error?.message || String(error));
      }
    }

    return worker.fetch(request, env, ctx);
  },
};
