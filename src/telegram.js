import { applyCustomEmojiPayload } from "./emoji.js";

const BOT_API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;

// Shared Telegram API transport. Every feature uses the same payload preparation.
export async function telegramRequest(env, method, payload = {}) {
  const prepared = applyCustomEmojiPayload(method, payload);
  const res = await fetch(BOT_API(env.BOT_TOKEN, method), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(prepared),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.description || `Telegram API error: ${method}`);
  return data.result;
}
