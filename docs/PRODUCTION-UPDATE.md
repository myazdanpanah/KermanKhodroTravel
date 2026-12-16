# آپدیت پروداکشن: بکاپ، آپدیت، برگشت

راهنمای کوتاه برای هر آپدیت روی سرور پروداکشن. ترتیب کار ثابت است: **اول بکاپ، بعد آپدیت.**
هر بکاپ تاریخ دارد، پس می‌شود بعداً فهمید کدام مربوط به کدام آپدیت است.

نسخهٔ فعلی استقرار با `docker-compose.prod.yml` کار می‌کند و ایمیج را از سورس خودش می‌سازد.
در این فایل `migrate` خودکار اجرا نمی‌شود؛ پس در مرحلهٔ ۳ دستی زده می‌شود.

## پیش‌نیاز

روی سرور، در پوشهٔ پروژه اجرا کنید:

```bash
cd ~/KermanKhodroTravel
```

نام‌ها باید همین‌ها باشند:

| چیز | نام |
|:---|:---|
| کانتینر دیتابیس | `nexivo_postgres` |
| دیتابیس | `nexivo` |
| کاربر دیتابیس | `nexivo_user` |
| کانتینر بک‌اند | `nexivo_backend` |

فایل‌های آپلودی از مسیر `/app/media` داخل کانتینر بک‌اند خوانده می‌شوند. پس لازم نیست نام والیوم را بدانید.

اگر این دستورها را از ویندوز با Git Bash اجرا می‌کنید، مسیرهایی که با `/` شروع می‌شوند (مثل `/app/media`) به مسیر ویندوز تبدیل می‌شوند و خطا می‌دهند. در آن حالت قبل از دستور، این را بگذارید:

```bash
export MSYS2_ARG_CONV_EXCL='*'
```

روی سرور لینوکس این کار لازم نیست.

## ۱. بکاپ

```bash
STAMP=$(date +%Y%m%d_%H%M)
mkdir -p backups

# دیتابیس: همهٔ داده‌ها و تنظیمات (برندینگ، SSO، LLM، تنظیمات ماژول‌ها)
docker exec nexivo_postgres pg_dump -U nexivo_user -d nexivo -Fc > backups/before_$STAMP.dump

# فایل‌های آپلودی: در دیتابیس نیستند، از مسیر بک‌اند خوانده می‌شوند
docker compose -f docker-compose.prod.yml exec -T backend \
  tar czf - -C /app/media . > backups/media_$STAMP.tar.gz

# نسخه و ایمیج فعلی، برای برگشت
git rev-parse --short HEAD > backups/version_$STAMP.txt
docker compose -f docker-compose.prod.yml images > backups/images_$STAMP.txt

ls -lh backups/*_$STAMP*
```

فایل‌ها با تاریخ شناخته می‌شوند:

- `backups/before_20260101_0930.dump` — دیتابیس
- `backups/media_20260101_0930.tar.gz` — فایل‌ها
- `backups/version_20260101_0930.txt` — کامیت فعلی
- `backups/images_20260101_0930.txt` — ایمیج‌های فعلی

تست کنید که هر دو فایل بکاپ خالی نباشند. `pg_dump` و `tar` اگر خطا بدهند هم فایل خالی می‌سازند:

```bash
test -s backups/before_$STAMP.dump && echo "database backup ok"
test -s backups/media_$STAMP.tar.gz && echo "media backup ok"
tar tzf backups/media_$STAMP.tar.gz | head
```

تا وقتی `ls` فایل‌ها را با اندازهٔ درست نشان ندهد و این دو تست پیام `ok` ندهند، سراغ آپدیت نروید.

## ۲. بکاپ را از سرور بیرون ببرید

بکاپ روی همان دیسک، بکاپ نیست. اگر دیسک خراب شود، هر دو از دست می‌روند.

```bash
scp user@server:~/KermanKhodroTravel/backups/before_$STAMP.dump .
```

## ۳. آپدیت

در ساعات کاری این کار را نکنید و مطمئن شوید کسی وارد سامانه نیست.

مرحله‌های ۱ و ۲ و آپدیت در `deploy.sh` جمع شده‌اند: بکاپ دیتابیس و فایل‌ها، ثبت نسخه، `git pull`، بیلد، `migrate`، `collectstatic`، و انتطار تا `/health/` سالم شود. اگر نسخهٔ تازه بالا نیاید، خودش به نسخهٔ قبل و همان بکاپ برمی‌گردد.

```bash
./deploy.sh
```

`migrate` و `collectstatic` حالا از `backend/entrypoint.sh` اجرا می‌شوند و دستی لازم نیستند.

اگر خواستید دستی همان کار را بکنید:

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

اگر `migrate` خطا داد، همان‌جا بایستید. برگشت بزنید (مرحلهٔ ۴).

بعد از بالا آمدن، این‌ها را چک کنید:

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=50 backend
```

## ۴. برگشت

برگشت با مایگریشن به عقب انجام نمی‌شود. برگشت درست، برگرداندن همان دامپ است.

کد را به همان کامیتی برگردانید که در `backups/version_$STAMP.txt` ثبت شده است. از `HEAD~1` استفاده نکنید: یک آپدیت می‌تواند چند کامیت داشته باشد و `HEAD~1` نسخهٔ قبل از آپدیت را برنمی‌گرداند.

```bash
# ۱. کد را به همان کامیت ثبت‌شده برگردانید
PREV=$(cat backups/version_$STAMP.txt)
git checkout $PREV

# ۲. دیتابیس را از بکاپ برگردانید
docker exec nexivo_postgres dropdb -U nexivo_user --if-exists nexivo
docker exec nexivo_postgres createdb -U nexivo_user nexivo
docker exec -i nexivo_postgres pg_restore -U nexivo_user -d nexivo --no-owner \
  < backups/before_$STAMP.dump

docker exec nexivo_postgres psql -U nexivo_user -d nexivo -Atc \
  "select count(*) from information_schema.tables where table_schema='public'"

# ۳. فایل‌های آپلودی را اگر لازم بود برگردانید
docker compose -f docker-compose.prod.yml exec -T backend \
  sh -c 'rm -rf /app/media/*'
docker compose -f docker-compose.prod.yml exec -T backend \
  tar xzf - -C /app/media < backups/media_$STAMP.tar.gz

# ۴. اپ را با کد قبل بالا بیاورید
docker compose -f docker-compose.prod.yml up -d --build
```

داده‌های بعد از بکاپ (کارهای همان بازهٔ کوتاه) در برگشت از دست می‌روند. برای همین بکاپ بلافاصله قبل از آپدیت گرفته می‌شود.

## ۵. آپدیت از صفحهٔ تنظیمات

تب «به‌روزرسانی» در `/erp/settings?tab=updates` همین کارها را از داخل سامانه انجام می‌دهد:

- **بررسی نسخه** — کامیت نصب‌شده را با شاخهٔ `main` روی گیت‌هاب مقایسه می‌کند و تغییرات تازه را نشان می‌دهد.
- **بکاپ** — دکمه‌های «بکاپ دیتابیس» و «بکاپ فایل‌ها»، فهرست بکاپ‌ها، دکمهٔ دانلود، ارسال به FTP و حذف.
- **سرور FTP** — آدرس، پورت، کاربر، رمز (رمز ذخیره‌شده رمزنگاری می‌شود) و پوشه. دکمهٔ «تست اتصال» اتصال را چک می‌کند.
- **بازهٔ آپدیت** — روز و ساعت. «درخواست آپدیت در این بازه» یک درخواست ثبت می‌کند.
- **آپدیت در لحظه** — دکمهٔ بالای کارت نسخه: گیت‌هاب را چک می‌کند، درخواست فوری ثبت می‌کند و وضعیت اجرا را تا پایان نشان می‌دهد.

خود صفحه کد را عوض نمی‌کند، چون کانتینر به سوکت داکر دسترسی ندارد. درخواست در دیتابیس می‌ماند و اسکریپت روی هاست آن را اجرا می‌کند:

```cron
* * * * * root /home/nexivo/KermanKhodroTravel/deploy/update-window.sh >> /var/log/nexivo-update.log 2>&1
```

`deploy/install.sh` این خط cron را در `/etc/cron.d/nexivo-update` نصب می‌کند، پس درخواست فوری حداکثر تا یک دقیقه بعد اجرا می‌شود. اگر خط cron را دستی می‌گذارید، همین هر دقیقه را بنویسید.

این اسکریپت با هدر `X-Update-Token` از سامانه می‌پرسد درخواستی رسیده یا نه، بعد `deploy.sh` را اجرا و نتیجه را برمی‌گرداند. توکن در `.env` است:

```bash
UPDATE_AGENT_TOKEN=یک رشتهٔ تصادفی بلند
```

اگر خالی باشد، این مسیرها بسته‌اند.

## ۶. تست ماهی یک بار

بکاپی که تست نشده، بکاپ نیست. روی دیتابیس جدا برگردانید.

```bash
docker exec nexivo_postgres createdb -U nexivo_user restore_test
docker exec -i nexivo_postgres pg_restore -U nexivo_user -d restore_test --no-owner \
  < backups/before_$STAMP.dump
docker exec nexivo_postgres psql -U nexivo_user -d restore_test -c "\dt" | head
docker exec nexivo_postgres dropdb -U nexivo_user restore_test
```

اگر جدول‌ها لیست شدند، بکاپ سالم است.

## چک‌لیست

| مرحله | انجام شد |
|:---|:---|
| بکاپ دیتابیس با تاریخ گرفته شد | ☐ |
| بکاپ فایل‌های آپلودی گرفته شد | ☐ |
| نسخه و ایمیج فعلی ثبت شد | ☐ |
| بکاپ از سرور بیرون برده شد | ☐ |
| `git pull` و `up -d --build` | ☐ |
| `migrate` بدون خطا تمام شد | ☐ |
| `collectstatic` تمام شد | ☐ |
| سامانه بالا آمد و لاگ بدون خطا بود | ☐ |
| یک صفحهٔ کلیدی دستی باز شد | ☐ |
