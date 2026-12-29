# معماری KKT AutoGuide

## 1. جریان کلی

```text
Repository
  → Inspector (inspect)
  → Catalog (catalog build) ── Scenario Generator (scenarios generate)
  → Permission Mapper (permissions map --runtime)
  → Scenario Registry (scenarios/*.yaml)
  → Runtime Manager (containers + fixture + backend/frontend)
  → Playwright Runner (run)
  → Raw facts + Screenshots + Raw video
  → Annotator (annotate)
  → Persian Content Builder (content build)
  → Piper TTS + Subtitles (voice build)
  → Video Composer (video build)
  → PDF + MkDocs Site (publish)
  → Quality Gate (quality check)
  → Human approval (approve) → Run Reporter (report)
```

`pipeline` همه این مراحل را به ترتیب اجرا می‌کند و در صورت شکست اجرای سناریو یا کنترل کیفیت متوقف می‌شود/خروجی غیرصفر می‌دهد.

## 2. اجزای پیاده‌سازی‌شده

| جزء | مسیر | مسئولیت |
|---|---|---|
| Config | `src/kkt_autoguide/config.py` | بارگذاری YAMLها و `.env`، مسیرها، برچسب نقش‌ها |
| Inspector | `src/kkt_autoguide/inspector/inspector.py` | استخراج Routeها، Guardها، ماژول‌های لانچر، اپ‌ها، مدل نقش، Seedها و تست‌ها |
| Catalog | `src/kkt_autoguide/catalog/catalog.py` | ساخت کاتالوگ ماژول‌ها و قابلیت‌ها با وضعیت چرخه حیات |
| Permissions | `src/kkt_autoguide/permissions/mapper.py` | ماتریس ایستا Guardها + بررسی Runtime با ورود واقعی هر نقش |
| Scenarios | `src/kkt_autoguide/scenarios/` | مدل Pydantic، Registry، اعتبارسنجی، تولید پیشنهاد |
| Runtime | `src/kkt_autoguide/runtime/manager.py` | روشن‌کردن کانتینرها، Fixture، اجرای سرورها، Health Check، توقف سرویس‌های خودمان |
| Fixture | `src/kkt_autoguide/runtime/seed_fixture.py` | ساخت/بازنشانی شرکت آزمایشی و کاربران `autoguide_*` |
| Playwright Runner | `src/kkt_autoguide/browser/runner.py` | اجرای ترتیبی سناریوها، Assertionها، ضبط تصویر و ویدئو، Trace در شکست |
| Cursor Overlay | `src/kkt_autoguide/browser/cursor.js` | نمایش نشانگر موس و موج کلیک در ویدئو و تصاویر |
| Capture | `src/kkt_autoguide/capture/manager.py` | نام‌گذاری و یافتن تصاویر خام و Annotated |
| Annotator | `src/kkt_autoguide/annotate/annotator.py` | کادر هدف، فلش، شماره مرحله، نوار توضیح فارسی RTL (Pillow + RAQM) |
| Content | `src/kkt_autoguide/content/builder.py` | تولید Markdown فارسی و متادیتای هر راهنما |
| TTS | `src/kkt_autoguide/tts/` | Adapter محلی Piper، تولید WAV هر مرحله، SRT و VTT |
| Video | `src/kkt_autoguide/video/composer.py` | FFmpeg: سوختن زیرنویس PNG فارسی + میکس صدای گوینده در نسخه narrated |
| PDF | `src/kkt_autoguide/publishers/pdf.py` | HTML راست‌چین + Chromium (Edge) print؛ PDF جامع و PDF هر ماژول |
| Site | `src/kkt_autoguide/publishers/site.py` | MkDocs Material (زبان fa، جهت rtl، جست‌وجو، صفحه نقش/ماژول/راهنما) |
| Quality Gate | `src/kkt_autoguide/quality/gate.py` | 26+ بررسی روی شواهد اجرا، ویدئوها، PDF، سایت و نشت رمز |
| Reporter | `src/kkt_autoguide/reporting/reporter.py` | گزارش HTML/Markdown هر اجرا |
| CLI | `src/kkt_autoguide/cli/main.py` | رابط خط فرمان |

## 3. داده‌ها و مکان ذخیره

- `config/`: تنظیمات پروژه، ضبط، خروجی، صدا (YAML).
- `scenarios/`: تعریف قابل بازبینی سناریوها.
- `schemas/`: قرارداد JSON Schema.
- `workspace/catalog/`: خروجی تحلیل، کاتالوگ، نقشه دسترسی، پیشنهاد سناریوها.
- `workspace/runs/<run-id>/`: یک پوشه برای هر اجرا شامل `run.json`، و برای هر سناریو `facts.json`، `raw/`، `annotated/`، `video/raw.webm`، `narration/`، `subtitles/`، `content/`، `voice.json`، `video_build.json` و `trace.zip` در شکست.
- `workspace/runtime/`: لاگ سرورهای اجراشده توسط AutoGuide.
- `workspace/approvals/`: تأیید انسانی هر اجرا.
- `output/`: فقط خروجی نهایی (PDF، سایت، ویدئوها).

## 4. جداسازی و استقلال

- هیچ فایلی در `backend/` یا `frontend/` تغییر نکرده است (فقط migrationهای معلق با بکاپ قبلی اعمال شدند).
- Fixture فقط کاربران `autoguide_*` را در شرکت موجود «سفرهای کرمان خودرو» می‌سازد/به‌روزرسانی می‌کند. شرکت جدید نمی‌سازد و ماژول‌های شرکت را تغییر نمی‌دهد.
- Playwright پروژه (`frontend/playwright.config.ts` و تست دبیرخانه) دست‌نخورده است؛ AutoGuide از Playwright پایتون استفاده می‌کند و روی پورت‌های همان config (3100/8010) سرور موقت خود را بالا می‌آورد.

## 5. گسترش

برای افزودن ماژول جدید: یک فایل YAML در `scenarios/<module>/` بسازید، `autoguide scenarios validate` بزنید و `autoguide pipeline <scenario-id>` اجرا کنید. اگر قابلیتی بدون سناریو باشد، `autoguide scenarios generate` آن را پیشنهاد می‌دهد.
