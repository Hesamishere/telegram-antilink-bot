import { applyCustomEmojiPayload } from "./emoji.js";

const BOT_API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

// Shared Telegram API transport. Every feature uses the same payload preparation.
export async function telegramRequest(env, method, payload = {}) {
  const prepared = applyCustomEmojiPayload(method, payload);
  for (let attempt = 0; attempt <= 2; attempt++) {
    const res = await fetch(BOT_API(env.BOT_TOKEN, method), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(prepared),
    });
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error(`Invalid Telegram API response: ${method}`);
    }
    if (res.status === 429 || data.error_code === 429) {
      const retryAfter = Number(data.parameters?.retry_after);
      if (Number.isFinite(retryAfter) && retryAfter >= 0 && attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
        continue;
      }
    }
    if (!data.ok) throw new Error(data.description || `Telegram API error: ${method}`);
    return data.result;
  }
  throw new Error(`Telegram API rate limit retries exhausted: ${method}`);
}
