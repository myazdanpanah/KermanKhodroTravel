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

نام والیوم فایل‌های آپلودی به نام پوشهٔ پروژه بستگی دارد. یک بار چک کنید:

```bash
docker volume ls | grep media
```

## ۱. بکاپ

```bash
STAMP=$(date +%Y%m%d_%H%M)
mkdir -p backups

# دیتابیس: همهٔ داده‌ها و تنظیمات (برندینگ، SSO، LLM، تنظیمات ماژول‌ها)
docker exec nexivo_postgres pg_dump -U nexivo_user -d nexivo -Fc -f /tmp/nexivo_$STAMP.dump
docker cp nexivo_postgres:/tmp/nexivo_$STAMP.dump backups/before_$STAMP.dump
docker exec nexivo_postgres rm /tmp/nexivo_$STAMP.dump

# فایل‌های آپلودی: در دیتابیس نیستند
docker run --rm -v nexivo_media_volume:/media -v "$PWD/backups":/b alpine \
  tar czf /b/media_$STAMP.tar.gz -C /media .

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

تا وقتی `ls` فایل دامپ را با اندازهٔ درست نشان ندهد، سراغ آپدیت نروید.

## ۲. بکاپ را از سرور بیرون ببرید

بکاپ روی همان دیسک، بکاپ نیست. اگر دیسک خراب شود، هر دو از دست می‌روند.

```bash
scp user@server:~/KermanKhodroTravel/backups/before_$STAMP.dump .
```

## ۳. آپدیت

در ساعات کاری این کار را نکنید و مطمئن شوید کسی وارد سامانه نیست.

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build

# در پروداکشن خودکار اجرا نمی‌شود؛ دستی بزنید
docker exec nexivo_backend python manage.py migrate
docker exec nexivo_backend python manage.py collectstatic --noinput

docker compose -f docker-compose.prod.yml restart backend celery celery-beat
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
docker cp backups/before_$STAMP.dump nexivo_postgres:/tmp/restore.dump
docker exec nexivo_postgres pg_restore -U nexivo_user -d nexivo --no-owner /tmp/restore.dump
docker exec nexivo_postgres rm /tmp/restore.dump

# ۳. فایل‌های آپلودی را اگر لازم بود برگردانید
docker run --rm -v nexivo_media_volume:/media -v "$PWD/backups":/b alpine \
  sh -c "rm -rf /media/* && tar xzf /b/media_$STAMP.tar.gz -C /media"

# ۴. اپ را با کد قبل بالا بیاورید
docker compose -f docker-compose.prod.yml up -d --build
```

داده‌های بعد از بکاپ (کارهای همان بازهٔ کوتاه) در برگشت از دست می‌روند. برای همین بکاپ بلافاصله قبل از آپدیت گرفته می‌شود.

## ۵. تست ماهی یک بار

بکاپی که تست نشده، بکاپ نیست. روی دیتابیس جدا برگردانید.

```bash
docker exec nexivo_postgres createdb -U nexivo_user restore_test
docker cp backups/before_$STAMP.dump nexivo_postgres:/tmp/test.dump
docker exec nexivo_postgres pg_restore -U nexivo_user -d restore_test --no-owner /tmp/test.dump
docker exec nexivo_postgres psql -U nexivo_user -d restore_test -c "\dt" | head
docker exec nexivo_postgres dropdb -U nexivo_user restore_test
docker exec nexivo_postgres rm /tmp/test.dump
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
