// Entry wrapper: slot game + existing AntiLink worker.
import worker from "./index.js";
import { handleSlotUpdate } from "./slot.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");

    // The AntiLink bot's existing Telegram webhook endpoint is /webhook.
    if (
      request.method === "POST" &&
      url.pathname === "/webhook" &&
      env.WEBHOOK_SECRET &&
      secret === env.WEBHOOK_SECRET
    ) {
      try {
        const update = await request.clone().json();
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
