# سخت‌سازی پروداکشن: پورت‌ها، دسترسی و باگ‌های امنیتی

این فایل تصمیم‌های استقرار را نگه می‌دارد: چه چیزی از بیرون دیده می‌شود، چرا، و چه چیزی باید در سرور تنظیم شود.

## ۱. مدل پورت‌ها

تنها سرویسی که پورت منتشر می‌کند `frontend` است. بقیه فقط داخل شبکهٔ compose دیده می‌شوند.

| سرویس | پورت داخل | پورت روی هاست | چه کسی می‌بیند |
|:---|:---|:---|:---|
| `frontend` | 3000 | `${NEXIVO_BIND_IP}:${NEXIVO_HTTP_PORT}` | تنها در ورودی |
| `backend` | 8000 | ندارد | فقط `frontend` |
| `postgres` | 5432 | ندارد | فقط `backend` و `celery` |
| `redis` | 6379 | ندارد | فقط سرویس‌های داخلی |

پیش‌فرض `.env.prod.example` این است: `127.0.0.1:18080`. یعنی حتی خود اپ هم از بیرون دیده نمی‌شود و فقط یک پروکسی روی خود سرور می‌تواند به آن برسد.

دو حالت دارید:

- **با پروکسی TLS روی هاست (توصیه‌شده):** `NEXIVO_BIND_IP=127.0.0.1` بماند. nginx یا Caddy روی سرور پورت ۴۴۳ را می‌گیرد و به `127.0.0.1:18080` می‌فرستد. فایروال فقط ۲۲ و ۴۴۳ را باز می‌گذارد.
- **بدون پروکسی:** `NEXIVO_BIND_IP=0.0.0.0` و `NEXIVO_HTTP_PORT` را عوض کنید. در این حالت HTTPS ندارید و ترافیک (و رمز عبور) روی شبکه باز است. برای سامانهٔ مالی این حالت را انتخاب نکنید.

### پورت غیرآشنا، امنیت نیست

عوض کردن ۸۰ به ۱۸۰۸۰ فقط اسکن‌های خودکار و آماتور را کم می‌کند. کسی که پورت را پیدا کند، همان دیوار را می‌بیند. امنیت واقعی از این‌ها می‌آید:

- فقط یک پورت باز و آن هم پشت TLS.
- رمز قوی روی دیتابیس و Redis (در compose اجباری شده است: بدون رمز، سرویس بالا نمی‌آید).
- فایروال روی هاست: `22`, `443` باز؛ بقیه بسته.
- به‌روزرسانی منظم ایمیج‌ها و پکیج‌ها.

## ۲. تغییر پورت در عمل

فایل `.env` کنار `docker-compose.prod.yml` را عوض کنید:

```bash
NEXIVO_HTTP_PORT=18443
NEXIVO_BIND_IP=127.0.0.1
```

بعد:

```bash
docker compose -f docker-compose.prod.yml up -d
```

هیچ فایل کدی عوض نمی‌شود. برای عوض کردن پورت داخلی، پورت سرویس در compose را عوض کنید؛ ولی لازم نیست: پورت‌های داخلی به بیرون راه ندارند.

## ۳. پروکسی روی هاست با دامنه و گواهی

**راه سریع:** روی سرور تازه `sudo deploy/install.sh` را بزنید. دامنه، ایمیل، نام شرکت و حساب مدیر را می‌پرسد، Docker و nginx را نصب می‌کند، گواهی می‌گیرد و استک را بالا می‌آورد.

### ادامه دادن یک نصب نیمه‌کاره

اجرای قبلی ممکن است وسط کار قطع شده باشد. در آن حالت لازم نیست چیزی را دستی پاک کنید: اسکریپت وضعیت را می‌خواند و از سرِ همان مرحله ادامه می‌دهد.

```bash
sudo deploy/install.sh --resume          # فقط مراحل باقی‌مانده
sudo deploy/install.sh --rebuild         # ساخت دوبارهٔ ایمیج‌ها و بالا آوردن استک
sudo deploy/install.sh --resume --rebuild  # هر دو با هم
```

- **`.env` موجود** باعث توقف نمی‌شود. دامنه‌ها از `ALLOWED_HOSTS` و پورت از `NEXIVO_HTTP_PORT` خوانده می‌شوند و فایل بازنویسی نمی‌شود.
- **`--resume`** همین رفتار را عمداً اجرا می‌کند.
- **`--rebuild`** برای آوردن کد تازه است: بدون آن، اگر `/health/` جواب بدهد مرحلهٔ ساخت رد می‌شود.

این مرحله‌ها در اجرای دوباره رد می‌شوند:

| مرحله | شرط رد شدن |
|---|---|
| نصب بسته‌ها | Docker، nginx و certbot نصب باشند |
| نوشتن `.env` | `.env` موجود باشد |
| بالا آوردن استک | `/health/` جواب بدهد و `--rebuild` نباشد |
| حساب مدیر | `bootstrap_admin --check` کد خروج ۰ بدهد (یک superuser هست) |
| فایل nginx | `/etc/nginx/sites-available/nexivo` باشد |
| گواهی | `/etc/letsencrypt/live/<دامنه>/fullchain.pem` باشد |

سؤال ایمیل فقط وقتی پرسیده می‌شود که گواهی نباشد. نام شرکت و رمز مدیر فقط وقتی پرسیده می‌شوند که هنوز حساب مدیری نباشد.

**راه دستی:** فایل آمادهٔ nginx روی هاست در `deploy/host-nginx.conf` است. پورت ۸۰ فقط برای گواهی و ریدایرکت است؛ سایت روی ۴۴۳ می‌آید.

```bash
apt update && apt install -y nginx certbot
mkdir -p /var/www/certbot

# دامنه را در فایل عوض کنید، بعد نصب کنید
cp deploy/host-nginx.conf /etc/nginx/sites-available/nexivo
sed -i 's/erp.example.com/your-domain.com/g' /etc/nginx/sites-available/nexivo
ln -sf /etc/nginx/sites-available/nexivo /etc/nginx/sites-enabled/nexivo
rm -f /etc/nginx/sites-enabled/default
```

**ترتیب مهم است:** بلوک ۴۴۳ به فایل گواهی اشاره می‌کند که هنوز وجود ندارد. پس اول آن بلوک را موقتاً کامنت کنید (از `# ── HTTPS` تا آخر فایل)، بعد:

```bash
nginx -t && systemctl reload nginx
certbot certonly --webroot -w /var/www/certbot \
  -d your-domain.com --email you@example.com --agree-tos --no-eff-email
```

بعد بلوک ۴۴۳ را از کامنت دربیاورید و:

```bash
nginx -t && systemctl reload nginx
```

در آخر در `.env` این‌ها را ست کنید و سرویس را بالا بیاورید:

```bash
ALLOWED_HOSTS=your-domain.com
CORS_ALLOWED_ORIGINS=https://your-domain.com
CSRF_TRUSTED_ORIGINS=https://your-domain.com
COOKIE_SECURE=1
```

تمدید گواهی خودکار است (تایمر `certbot.timer`). یک بار تستش کنید:

```bash
certbot renew --dry-run
systemctl list-timers | grep certbot
```

## ۴. چیزهایی که در compose سخت شد

- **بدون رمز، بالا نمی‌آید:** `POSTGRES_PASSWORD`، `REDIS_PASSWORD` و `DJANGO_SECRET_KEY` با `${VAR:?}` خوانده می‌شوند. اگر در `.env` نباشند، compose با پیام واضح خطا می‌دهد و سرویس با مقدار پیش‌فرض بالا نمی‌آید.
- **Redis با رمز:** `--requirepass` و `REDIS_URL=redis://:...@redis:6379/0`.
- **هیچ پورت میزبان برای دیتابیس و Redis.** قبلاً هم نبود؛ حالا در جدول بالا مستند است تا کسی اضافه‌اش نکند.
- **`no-new-privileges` روی همهٔ سرویس‌ها** و `cap_drop: ALL` روی بک‌اند و Celery.
- **محدودیت لاگ:** هر سرویس حداکثر ۳ فایل ۱۰ مگابایتی. بدون این، یک خطای تکرارشونده دیسک را پر می‌کند و سامانه می‌خوابد.
- **healthcheck برای هر سرویس:** `postgres`، `redis`، `backend` و `frontend`. `backend` از `/health/` استفاده می‌کند و `frontend` هم از `backend` سالم بالا می‌آید.

## ۵. تنظیمات Django که از `.env` می‌آید

| متغیر | کار |
|:---|:---|
| `ALLOWED_HOSTS` | دامنهٔ واقعی. پیش‌فرض `*` فقط برای راه‌اندازی اول است؛ در پروداکشن پرش کنید. نام‌های `127.0.0.1`، `localhost`، `[::1]` و `backend` همیشه پذیرفته می‌شوند تا healthcheck کانتینر جواب بگیرد. |
| `CORS_ALLOWED_ORIGINS` | مبدأ مرورگر، مثل `https://erp.example.com`. |
| `CSRF_TRUSTED_ORIGINS` | همان مبدأ، وقتی پشت پروکسی TLS هستید. |
| `COOKIE_SECURE` | بعد از فعال شدن HTTPS روی `1` بگذارید. قبل از آن `0` بماند، وگرنه ورود در حلقه می‌افتد. |
| `TRUST_PROXY` | پیش‌فرض `1`. هدر `X-Forwarded-Proto` را باور می‌کند تا Django بداند درخواست HTTPS است. |

## ۶. کارهای سرور که در فایل نیست

این‌ها دستی و یک بار انجام می‌شوند:

1. **فایروال:** فقط `22/tcp` و `443/tcp` باز. با `ufw`:
   ```bash
   ufw default deny incoming
   ufw allow 22/tcp
   ufw allow 443/tcp
   ufw enable
   ```
2. **SSH:** ورود با کلید، `PermitRootLogin no`، و بهتر است پورت SSH هم از ۲۲ عوض شود.
3. **fail2ban** روی SSH و روی مسیر ورود سایت.
4. **TLS:** گواهی Let's Encrypt با `certbot` یا Caddy. بعد از آن `COOKIE_SECURE=1` و `CSRF_TRUSTED_ORIGINS=https://...` را ست کنید.
5. **به‌روزرسانی سیستم:** `unattended-upgrades` برای وصله‌های امنیتی.

## ۷. چک سریع بعد از استقرار

```bash
# فقط یک پورت باید از بیرون دیده شود
ss -lntp | grep -E ':(80|443|18080|5432|6379|8000|3000)\b'

# دیتابیس و Redis نباید از هاست جواب بدهند
nc -zv 127.0.0.1 5432   # باید refused باشد
nc -zv 127.0.0.1 6379   # باید refused باشد

# سلامت اپ
curl -fsS http://127.0.0.1:18080/health/
```

پاسخ سالم چنین است:

```json
{"status": "ok", "version": "abc1234", "checks": {"database": true, "cache": true}}
```
