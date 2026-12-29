# KKT AutoGuide

ابزار مستقل تولید خودکار راهنمای کاربری فارسی برای سامانه **Kerman Khodro Travel**.
این ابزار مخزن را تحلیل می‌کند، سناریوهای آموزشی را در محیط محلی و با داده آزمایشی اجرا می‌کند و از اجرای واقعی، خروجی‌های زیر را می‌سازد:

- راهنمای تصویری PDF (فارسی، راست‌چین، قابل جست‌وجو)
- سایت راهنمای آنلاین (MkDocs Material، جست‌وجو، دسته‌بندی بر اساس ماژول و نقش)
- ویدئوی آموزشی در دو نسخه:
  - `narrated`: با گوینده فارسی محلی (Piper) و زیرنویس
  - `subtitle-only`: بدون گوینده و بدون صدا، با زیرنویس چسبیده به تصویر
- گزارش کیفیت و گزارش اجرا

> این ابزار در زمان اجرا چیزی در Frontend یا Backend تغییر نمی‌دهد. خروجی آن از طریق دستور `training-catalog` و سپس `python manage.py sync_training_guides` به «مرکز آموزش» داخل سامانه (ماژول `training`) همگام می‌شود.

## پیش‌نیازها

- Windows 11 (تست‌شده) با PowerShell یا Git Bash
- Python 3.11 در `.venv` مخزن
- Node.js و وابستگی‌های Frontend (نصب‌شده در `frontend/node_modules`)
- Docker با کانتینرهای `nexivo_db` (PostgreSQL روی پورت 5544) و `nexivo_redis`
- Microsoft Edge (کانال Playwright مطابق `frontend/playwright.config.ts`)
- `ffmpeg` و `ffprobe` روی PATH
- دسترسی اینترنت فقط برای دانلود اولیه وابستگی‌ها، فونت و مدل صدا

### نصب وابستگی‌های پایتون

```bash
.venv/Scripts/python.exe -m pip install playwright==1.56.0 pydantic==2.11.7 mkdocs-material==9.6.20 piper-tts==1.9.2 pypdf==5.9.0
```

`Pillow`، `PyYAML` و `Jinja2` از قبل در `.venv` موجود بودند.

### دارایی‌های محلی (یک‌بار)

```bash
# فونت وزیرمتن (OFL) — در autoguide/assets/fonts
curl -sL -o autoguide/assets/fonts/Vazirmatn-Regular.ttf https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Regular.ttf
curl -sL -o autoguide/assets/fonts/Vazirmatn-Medium.ttf  https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Medium.ttf
curl -sL -o autoguide/assets/fonts/Vazirmatn-Bold.ttf    https://github.com/rastikerdar/vazirmatn/raw/master/fonts/ttf/Vazirmatn-Bold.ttf

# مدل صدای فارسی Piper (آفلاین) — در autoguide/assets/audio/voices
.venv/Scripts/python.exe -m piper.download_voices --download-dir autoguide/assets/audio/voices fa_IR-gyro-medium
```

### تنظیمات محرمانه

```bash
cp autoguide/.env.example autoguide/.env
```

مقدار `AUTOGUIDE_FIXTURE_PASSWORD` رمز کاربران آزمایشی `autoguide_<role>` است. این فایل وارد Git نمی‌شود.

## استفاده سریع

روی Windows از `autoguide\autoguide.cmd` استفاده کنید، یا در Git Bash:

```bash
export PYTHONPATH=autoguide/src
.venv/Scripts/python.exe -m kkt_autoguide.cli.main <command>
```

```bash
# بررسی محیط و وابستگی‌ها
autoguide doctor

# تحلیل مخزن و ساخت کاتالوگ قابلیت‌ها
autoguide inspect
autoguide catalog build
autoguide permissions map --runtime
autoguide scenarios validate
autoguide scenarios generate

# اجرای کامل یک سناریو: run → annotate → content → voice → video → publish → quality → report
autoguide pipeline authentication.login

# اجرای کامل همه سناریوها
autoguide pipeline --all

# ساخت فهرست و رسانه‌های مرکز آموزش داخل سامانه از آخرین اجرا
autoguide training-catalog --run latest

# اجرای فقط سناریوها (بدون تولید خروجی)
autoguide run --module launcher
```

## ساختار خروجی‌ها

| مسیر | محتوا |
|---|---|
| `autoguide/output/pdf/kkt-autoguide-full.pdf` | راهنمای جامع همه سناریوها |
| `autoguide/output/pdf/kkt-autoguide-<module>.pdf` | راهنمای مستقل هر ماژول |
| `autoguide/output/html/site/index.html` | سایت راهنمای آنلاین (قابل سرو محلی) |
| `autoguide/output/video/<scenario-id>/narrated.mp4` | ویدئو با گوینده فارسی |
| `autoguide/output/video/<scenario-id>/subtitle-only.mp4` | ویدئو بدون صدا، با زیرنویس |
| `autoguide/output/video/<scenario-id>/guide.srt` ، `guide.vtt` | زیرنویس‌ها |
| `autoguide/output/training/training_catalog.json` | فهرست ساخت‌یافته آموزش‌ها برای مرکز آموزش داخل سامانه |
| `autoguide/output/training/media/` | تصاویر Annotated، دو نسخه ویدیو، زیرنویس و PDF هر ماژول برای مرکز آموزش |
| `autoguide/workspace/runs/<run-id>/` | شواهد اجرا: facts، تصاویر خام و Annotated، ویدئوی خام، گزارش کیفیت |
| `autoguide/workspace/reports/` | گزارش اجرا و کنترل کیفیت (HTML/Markdown) |
| `autoguide/workspace/catalog/` | inspection، کاتالوگ، نقشه دسترسی، پیشنهاد سناریو |

## همگام‌سازی با مرکز آموزش سامانه

مرکز آموزش داخل سامانه (بک‌اند `backend/apps/training` و صفحه‌های `/erp/training`) از کاتالوگ این ابزار تغذیه می‌شود:

```bash
# ساخت کاتالوگ و رسانه‌ها (در publish و pipeline هم خودکار اجرا می‌شود)
export PYTHONPATH=autoguide/src
.venv/Scripts/python.exe -m kkt_autoguide.cli.main training-catalog --run latest

# وارد کردن کاتالوگ در دیتابیس و کپی رسانه‌ها به backend/media/training
cd backend
../.venv/Scripts/python.exe manage.py sync_training_guides
```

پس از هر تغییر در آموزش‌ها این دو دستور را اجرا کنید تا محتوای مرکز آموزش به‌روز شود. نمایش آموزش‌ها در سامانه بر اساس نقش و دسترسی واقعی کاربر در بک‌اند فیلتر می‌شود؛ این ابزار فقط محتوا را تولید می‌کند.

## انتشار و تأیید انسانی

کنترل کیفیت پس از تولید خروجی‌ها اجرا می‌شود. اگر همه بررسی‌ها موفق باشند، وضعیت انتشار `needs_review` است تا بازبین انسانی خروجی‌ها را ببیند و تأیید کند:

```bash
autoguide approve --run latest --reviewer "نام بازبین"
autoguide quality check --run latest
```

پس از تأیید، وضعیت به `approved` تغییر می‌کند. هیچ سناریوی شکست‌خورده‌ای منتشر نمی‌شود.

## مستندات

مستندات کامل در `autoguide/docs/` قرار دارد:

- [DISCOVERY_REPORT.md](docs/DISCOVERY_REPORT.md)
- [ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [DATA_CONTRACTS.md](docs/DATA_CONTRACTS.md)
- [ROLE_PERMISSION_MODEL.md](docs/ROLE_PERMISSION_MODEL.md)
- [LOCAL_RUNTIME.md](docs/LOCAL_RUNTIME.md)
- [SCENARIO_AUTHORING.md](docs/SCENARIO_AUTHORING.md)
- [CAPTURE_AND_ANNOTATION.md](docs/CAPTURE_AND_ANNOTATION.md)
- [PERSIAN_CONTENT_GUIDE.md](docs/PERSIAN_CONTENT_GUIDE.md)
- [VIDEO_AND_TTS.md](docs/VIDEO_AND_TTS.md)
- [PDF_AND_WEB_PUBLISHING.md](docs/PDF_AND_WEB_PUBLISHING.md)
- [SECURITY_AND_PRIVACY.md](docs/SECURITY_AND_PRIVACY.md)
- [TESTING_AND_QUALITY.md](docs/TESTING_AND_QUALITY.md)
- [TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)
- [TECHNICAL_DECISIONS.md](docs/TECHNICAL_DECISIONS.md)

## نکات مهم

- همه اجراها فقط در شرکت «سفرهای کرمان خودرو» (همان شرکت موجود در دیتابیس توسعه) و با کاربران `autoguide_*` انجام می‌شود. ماژول‌های شرکت تغییر نمی‌کند.
- فقط سرورهایی که AutoGuide خودش اجرا کرده باشد در پایان متوقف می‌شود؛ سرورهای در حال استفاده کاربر دست نمی‌خورند.
- اجرای موازی غیرفعال است (`workers=1`) و هر سناریو در Context مرورگر مستقل اجرا می‌شود.
