# AntiLink Manager — Cloudflare Workers

نسخه اولیه مهاجرت ربات مدیریت گروه از Python/long polling به Cloudflare Workers/Webhook.

## پیش‌نیازها
- حساب Cloudflare
- Node.js و npm روی سیستم
- توکن ربات تلگرام
- ربات باید در گروه ادمین باشد و دسترسی Delete messages و Restrict members داشته باشد.
- برای دریافت همه پیام‌های گروه، Privacy Mode ربات را از BotFather خاموش کنید؛ یا ربات را ادمین گروه کنید.

## 1) نصب ابزار
```bash
npm install
npx wrangler login
```

## 2) ساخت دیتابیس D1
```bash
npx wrangler d1 create antilink-manager-db
```
مقدار `database_id` خروجی را در `wrangler.toml` جایگزین کنید.

## 3) ساخت جدول‌ها
```bash
npx wrangler d1 execute antilink-manager-db --remote --file=./schema.sql
```

## 4) تنظیم Secretها
مقادیر واقعی را در چت، GitHub یا فایل‌های عمومی قرار ندهید.
```bash
npx wrangler secret put BOT_TOKEN
npx wrangler secret put BOT_ID
npx wrangler secret put WEBHOOK_SECRET
npx wrangler secret put ALANCHAND_TOKEN
```
اگر قابلیت قیمت را نمی‌خواهید، می‌توانید `ALANCHAND_TOKEN` را تنظیم نکنید.

## 5) Deploy
```bash
npm run deploy
```

## 6) ثبت Webhook تلگرام
پس از Deploy، آدرس Worker را در دستور زیر جایگزین کنید:
```bash
curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -d "url=https://<YOUR-WORKER-URL>/webhook" \
  -d "secret_token=<WEBHOOK_SECRET>" \
  -d 'allowed_updates=["message","callback_query"]'
```

## دستورات
- `/help`
- `/mute [دقیقه]` و `/unmute` (با ریپلای)
- `/lock` و `/unlock`
- `/tag لقب` و `/untag` (با ریپلای)
- `/vip`، `/unvip` و `/viplist`
- `/antilink on|off`
- `/antiswear on|off`
- `/welcome on|off`
- `/setwelcome متن`
- `/setchannel @channel` یا `/setchannel off`
- `/price`
- `/ping`

## نکات
- تنظیمات گروه و VIP در D1 ذخیره می‌شوند.
- اخطارهای ضدلینک/ضدفحش پس از 20 ثانیه پاک می‌شوند.
- فرمان‌های مدیریتی باید در گروه استفاده شوند.
- برای حفظ امنیت، توکن‌ها فقط در Cloudflare Secrets ذخیره شوند.
