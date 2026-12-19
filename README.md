# AntiLink Manager — Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Hesamishere/telegram-antilink-bot)

> قبل از Deploy، دیتابیس D1 و Secretهای حساب خودتان را طبق [راهنمای استقرار](docs/DEPLOYMENT.md) تنظیم کنید. دکمه، سرویس‌های خارجی و Webhook تلگرام را به‌تنهایی پیکربندی نمی‌کند.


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

> `schema.sql` طرح پایه را ایجاد می‌کند. جدول‌های اختصاصی قابلیت‌ها نیز هنگام اجرای Worker و از طریق توابع `ensure*Tables()` به‌صورت خودکار ایجاد می‌شوند؛ برای بررسی کامل، لاگ اولین اجرای Worker را کنترل کنید.

## 4) تنظیم Secretها
مقادیر واقعی را در چت، GitHub یا فایل‌های عمومی قرار ندهید.
```bash
npx wrangler secret put BOT_TOKEN
npx wrangler secret put BOT_ID
npx wrangler secret put WEBHOOK_SECRET
```

### تنظیم Owner/Sudo
برای تعیین Owner/Sudoها، در Cloudflare Worker یک Environment Variable با نام `SUPERUSER_IDS` تعریف کن و شناسه‌های عددی تلگرام را با کاما جدا کن؛ مثلاً:
```text
SUPERUSER_IDS=123456789,987654321
```
اگر این متغیر تعریف نشده یا خالی باشد، هیچ شناسه‌ای به‌صورت پیش‌فرض Sudo نیست. حتماً شناسه مالک خودتان را صریحاً تنظیم کنید. این مقدار را در بخش Variables تنظیم کن؛ نیازی به ثبت آن به‌عنوان Secret نیست.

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
- `/ping`

## نکات
- تنظیمات گروه و VIP در D1 ذخیره می‌شوند.
- اخطارهای ضدلینک/ضدفحش پس از 20 ثانیه پاک می‌شوند.
- فرمان‌های مدیریتی باید در گروه استفاده شوند.
- برای حفظ امنیت، توکن‌ها فقط در Cloudflare Secrets ذخیره شوند.


## موتور دانلود TikTok با yt-dlp

دانلودر دیگر به APIهای عمومی TikWM یا Workerهای ناشناس وابسته نیست. موتور yt-dlp در پوشه `downloader/` به‌صورت یک سرویس Docker جدا اجرا می‌شود؛ بنابراین برای فعال‌شدن این قابلیت به یک VPS یا سرور همیشه‌روشن با Docker و یک دامنه دارای HTTPS نیاز است.

### راه‌اندازی سرویس دانلودر روی VPS

1. مخزن را روی VPS دریافت کنید و وارد پوشه شوید:
   ```bash
   git clone https://github.com/Hesamishere/telegram-antilink-bot.git
   cd telegram-antilink-bot/downloader
   ```
2. یک کلید تصادفی طولانی بسازید و در فایل خصوصی `.env` قرار دهید:
   ```bash
   cp .env.example .env
   openssl rand -hex 32
   nano .env
   ```
   خروجی دستور را به‌عنوان مقدار `DOWNLOAD_API_KEY` بگذارید. فایل `.env` را در GitHub یا چت ارسال نکنید.
3. سرویس را اجرا کنید:
   ```bash
   docker compose up -d --build
   ```
   سرویس داخل VPS روی `127.0.0.1:8000` گوش می‌دهد. آن را مستقیماً روی اینترنت منتشر نکنید؛ برای دسترسی Worker باید یک reverse proxy با HTTPS (مثلاً Caddy یا Nginx) روی دامنه خودتان تنظیم کنید و مسیرها را به پورت 8000 هدایت کنید.
4. پس از آماده‌شدن دامنه HTTPS، در Cloudflare Worker این دو Secret را تنظیم کنید:
   - `DOWNLOADER_API_URL`: آدرس HTTPS سرویس، بدون `/download` در انتها
   - `DOWNLOADER_API_KEY`: دقیقاً همان کلید داخل فایل `.env`

### نکات
- فقط لینک‌های TikTok پذیرفته می‌شوند.
- حداکثر حجم فایل ۴۵ مگابایت است.
- برای ترکیب صدا و تصویر، FFmpeg داخل Docker نصب می‌شود.
- سرویس API با کلید Bearer محافظت می‌شود و فایل‌های موقت پس از پاسخ حذف می‌شوند.
- yt-dlp متن‌باز و رایگان است، اما سرویس میزبانی VPS رایگان نیست و پشتیبانی سایت‌ها ممکن است با تغییرات آن‌ها دستخوش تغییر شود.


## قابلیت‌های تکمیلی مدیریت گروه
- `/link` ساخت یا نمایش لینک دعوت پایدار گروه؛ `/newlink` ساخت لینک تازه و تلاش برای باطل‌کردن لینک قبلی
- `/groupinfo` یا `/group` نمایش اطلاعات گروه، تعداد اعضا و مدیران
- `/admins`، `/members` و `/rules`
- `/report` با ریپلای به پیام کاربر و توضیح اختیاری، گزارش را در گروه به مدیران اعلام می‌کند
- `/pin` و `/unpin` با ریپلای به پیام
- `/purge 20` با ریپلای به پیام ابتدایی بازه؛ حداکثر ۵۰ پیام
- `/coin`، `/dice` و `/8ball`
- `/leaderboard` جدول ۱۰ عضو فعال بر اساس پیام‌هایی که از زمان فعال‌بودن آمار ثبت شده‌اند

دستورات مدیریتی به دسترسی مناسب ربات نیاز دارند. برای ساخت لینک دعوت، دسترسی Invite Users و برای سنجاق‌کردن، دسترسی Pin Messages لازم است. حذف پیام‌های قدیمی‌تر از محدودیت زمانی تلگرام ممکن است ناموفق باشد.


## Extra group commands

- `/ban` or `/بن` by replying to a member; `/unban` or `/آنبن` to lift a ban.
- `/id` in a group shows a **Ban member** button with a confirmation step and an Unban button after the action.
- `/joke` fetches an English joke from the community-maintained Official Joke API; `/joke fa` uses the built-in Persian fallback set.
- `/bio` generates a short profile bio locally; choose `chill`, `dark`, `cool`, or `simple` (Persian aliases are supported).

### Community references

- Jokes API format and endpoint: [15Dkatz/official_joke_api](https://github.com/15Dkatz/official_joke_api) — the bot calls its public random-joke endpoint and keeps a Persian fallback.
- Bio generator concept: [codebucks27/AI-Powered-Twitter-Bio-Generator](https://github.com/codebucks27/AI-Powered-Twitter-Bio-Generator) — its AI/Groq web stack requires a separate API key, so this Worker uses a lightweight, local, no-key template generator instead of copying that app or requiring a paid service.


## Telegram Mini App — Spin Wheel

گردونه تعاملی از پروژه [spean-wheel](https://github.com/Hesamishere/spean-wheel) استفاده می‌کند و API آن داخل همین Cloudflare Worker اجرا می‌شود.

### راه‌اندازی یک‌باره Mini App
1. مطمئن شو GitHub Pages مخزن `Hesamishere/spean-wheel` فعال است و آدرس `https://hesamishere.github.io/spean-wheel/` باز می‌شود.
2. در `@BotFather`، ربات را انتخاب کن و از بخش تنظیمات Mini App، همین آدرس GitHub Pages را به‌عنوان Main Mini App ثبت کن.
3. Worker را با نسخه جدید Deploy کن.

### استفاده
- در گروه دستور `/spin` را بزن تا گردونه‌ای برای همان گروه ساخته شود.
- در گروه یا کانال دستور `/arena` را بزن تا یک بازی Arena زنده ساخته شود؛ در کانال ربات باید ادمین و دارای مجوز انتشار پیام باشد.
- سازنده پلیرها و امتیازها را در Mini App تنظیم و بازی را شروع می‌کند. تا وقتی صفحه سازنده باز است، موقعیت توپ به Worker و D1 ارسال می‌شود و سایر بینندگان از همان جلسه وضعیت بازی را زنده دریافت می‌کنند؛ در پایان ربات پیام اولیه را با نام برنده به‌روزرسانی می‌کند.
- در پیوی دستور `/spin` را بزن و گروه مقصد را انتخاب کن؛ نتیجه با ویرایش پیام اولیه گردونه در گروه اعلام می‌شود.
- برای کانال عمومی، ربات را ادمین کن و در پیوی دستور `/spin @channelusername` را بزن. ربات باید مجوز انتشار پیام داشته باشد؛ پیام نتیجه روی همان پیام اولیه کانال ویرایش می‌شود.
- مقدار خام Point هر نفر تا یک میلیارد قابل تنظیم است؛ مجموع پوینت‌ها را می‌توان روی ۱۰، ۱۰۰، ۱٬۰۰۰ یا ۱۰٬۰۰۰ نرمال کرد.
- سازنده گردونه می‌تواند شرکت‌کننده‌ها و Pointها را تنظیم و فقط یک بار آن گردونه را بچرخاند.
- سایر اعضا می‌توانند گردونه را مشاهده کنند، اما امکان ویرایش یا چرخاندن ندارند.
- برنده با انتخاب تصادفی سمت Worker مشخص می‌شود؛ مرورگر فقط انیمیشن را نمایش می‌دهد.

اعتبارسنجی `Telegram.WebApp.initData` در Worker انجام می‌شود. هیچ توکن رباتی داخل صفحه GitHub Pages قرار نمی‌گیرد.


## مستندات و نقشه راه

- [راهنمای استقرار Cloudflare و Railway](docs/DEPLOYMENT.md)
- [سیاست شاخه‌ها و ادغام](docs/BRANCHING.md)
- [نقشه راه تقسیم کار ایجنت‌ها](docs/AGENT-ROADMAP.md)
- [طرح توسعه yt-dlp و سرویس MTProto](docs/MEDIA-PIPELINE.md)

موارد مربوط به yt-dlp عمومی، صف دانلود، آپلود MTProto و میزبانی Railway در این مرحله **پیشنهاد و برنامه آینده** هستند؛ نسخه فعلی دانلودر فقط TikTok را می‌پذیرد و سقف ۴۵ مگابایت دارد.
