import { applyCustomEmojiPayload } from "./emoji.js";

const BOT_API = (token, method) => `https://api.telegram.org/bot${token}/${method}`;
const JSON_FIELDS = new Set(["reply_markup", "entities", "caption_entities", "reply_parameters", "link_preview_options"]);

function preparePayload(method, payload) {
  if (typeof FormData !== "undefined" && payload instanceof FormData) {
    const entries = [...payload.entries()];
    const plain = {};
    for (const [key, value] of entries) {
      if (typeof value !== "string") continue;
      if (JSON_FIELDS.has(key)) {
        try { plain[key] = JSON.parse(value); } catch { plain[key] = value; }
      } else {
        plain[key] = value;
      }
    }
    const prepared = applyCustomEmojiPayload(method, plain);
    const form = new FormData();
    const seen = new Set();
    for (const [key, value] of entries) {
      seen.add(key);
      if (typeof value !== "string") {
        form.append(key, value);
      } else if (Object.hasOwn(prepared, key)) {
        const next = prepared[key];
        form.append(key, JSON_FIELDS.has(key) && typeof next !== "string" ? JSON.stringify(next) : String(next));
      } else {
        form.append(key, value);
      }
    }
    for (const [key, value] of Object.entries(prepared)) {
      if (seen.has(key) || value == null) continue;
      form.append(key, JSON_FIELDS.has(key) && typeof value !== "string" ? JSON.stringify(value) : String(value));
    }
    return { body: form };
  }
  const prepared = applyCustomEmojiPayload(method, payload);
  return {
    headers: { "content-type": "application/json" },
    body: JSON.stringify(prepared),
  };
}

// The only Telegram HTTP transport used by Worker modules.
export async function telegramRequest(env, method, payload = {}) {
  const request = preparePayload(method, payload);
  for (let attempt = 0; attempt <= 2; attempt++) {
    const res = await fetch(BOT_API(env.BOT_TOKEN, method), {
      method: "POST",
      ...request,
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
  throw new Error("Telegram API rate limit retries exhausted: " + method);
}
