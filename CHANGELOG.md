# Changelog

All notable changes to the Nexivo platform are documented here.

## [Unreleased] — December 13, 2026

### 🚀 استقرار پروداکشن با یک دستور و صفحهٔ به‌روزرسانی
- **`deploy/install.sh`** — نصب تعاملی: دامنه و ایمیل، نام شرکت و حساب مدیر، نصب Docker و nginx و certbot، ساخت `.env` با رمزهای تصادفی، بالا آوردن استک و گرفتن گواهی Let's Encrypt. `--https-only` بعداً بلوک ۴۴۳ را روشن می‌کند.
- **`bootstrap_admin`** — دستور مدیریتی تازه: شرکت و کاربر مدیر را می‌سازد (۲۰ ماژول فعال، `role=admin`، `is_staff`، `is_superuser`). اجرای دوباره امن است.
- **صفحهٔ «به‌روزرسانی»** در تنظیمات (`/erp/settings?tab=updates`): مقایسهٔ کامیت نصب‌شده با گیت‌هاب، بکاپ دیتابیس و فایل‌ها، دانلود بکاپ، ارسال به FTP، تنظیم بازهٔ آپدیت و درخواست اجرا. همه از کیت سراسری.
- **اپ `updater`** — مدل‌های تنظیمات، بکاپ‌ها و درخواست‌ها؛ رمز FTP با Fernet ذخیره می‌شود؛ درخواست‌ها با توکن `UPDATE_AGENT_TOKEN` به اسکریپت روی هاست داده می‌شوند.
- **`deploy/update-window.sh`** — کرون هاست: درخواست رسیده را از سامانه می‌گیرد، `deploy.sh` را اجرا و نتیجه را برمی‌گرداند.
- **`/health/`** — اندپوینت بدون ورود برای compose و `deploy.sh`: دیتابیس و Redis را چک می‌کند و نسخه را برمی‌گرداند. نام‌های `127.0.0.1`، `localhost`، `[::1]` و `backend` همیشه در `ALLOWED_HOSTS` پذیرفته می‌شوند تا healthcheck با دامنهٔ واقعی هم جواب بگیرد.
- **`backend/entrypoint.sh`** — `migrate` و `collectstatic` قبل از gunicorn؛ فقط کانتینر بک‌اند (`RUN_MIGRATIONS=1`). با خطای دیتابیس تا ۳۰ بار تلاش می‌کند.
- **`deploy.sh`** — بکاپ تاریخ‌دار، `git pull`، بیلد، انتظار `/health/`، و برگشت خودکار به کامیت و دامپ قبلی. `.env` را می‌خواند، پس تغییر پورت healthcheck را خراب نمی‌کند. پیام برگشت می‌گوید داده‌های بعد از بکاپ از دست می‌روند.
- **سخت‌سازی compose و پورت‌ها** — تنها `frontend` پورت منتشر می‌کند و آن هم `127.0.0.1:18080`؛ دیتابیس و Redis و بک‌اند هیچ پورت میزبانی ندارند. رمز اجباری برای Postgres و Redis، `no-new-privileges`، `cap_drop`، سقف لاگ و healthcheck برای هر سرویس.
- **nginx میزبان** — `deploy/host-nginx.conf`: پورت ۸۰ فقط برای گواهی و ریدایرکت، سایت روی ۴۴۳، پشتیبانی از `/ws`.
- **`redis-py` 6.4** — رشد نسخه از `redis<6.0` به `redis>=6.1,<7.0`، چون kombu در celery 5.6 نسخهٔ پایین‌تر را رد می‌کند و worker با `VersionMismatch` بالا نمی‌آمد.
- **nginx فرانت** — مسیر بک‌اند با `resolver 127.0.0.11` در زمان هر درخواست resolve می‌شود، پس بازسازی بک‌اند دیگر ۵۰۲ نمی‌دهد؛ مسیر `/health/` و هدرهای امنیتی هم اضافه شد.

### 🚢 راهنمای بکاپ و آپدیت پروداکشن (`docs/PRODUCTION-UPDATE.md`)
- **یک ترتیب ثابت برای هر آپدیت** — اول بکاپ، بعد آپدیت. دامپ دیتابیس با `pg_dump -Fc` و نام تاریخ‌دار (`backups/before_<تاریخ>.dump`)، آرشیو فایل‌های آپلودی، و ثبت کامیت و ایمیج فعلی در دو فایل تاریخ‌دار.
- **`migrate` در پروداکشن خودکار نیست** — `docker-compose.prod.yml` هیچ `command`ی ندارد و `backend/Dockerfile` فقط gunicorn را بالا می‌آورد. پس `migrate` و `collectstatic` بعد از `up -d --build` دستی زده می‌شوند؛ این در راهنما و README نوشته شد.
- **فایل‌های آپلودی از `/app/media` کانتینر بک‌اند** گرفته می‌شوند، نه با نام والیوم. نام والیوم به نام پوشهٔ پروژه بستگی دارد و نوشتن نام اشتباه یک والیوم خالی می‌سازد و بکاپ در سکوت خالی می‌شود.
- **برگشت با کامیت ثبت‌شده، نه `HEAD~1`** — یک آپدیت می‌تواند چند کامیت باشد؛ کد از `backups/version_<تاریخ>.txt` برمی‌گردد و دیتابیس از همان دامپ.
- **تست خالی نبودن و تست ماهانه** — سه خط `test -s` بکاپ خالی را رد می‌کند و راهنما یک بخش برگشت روی دیتابیس جدا دارد.
- **تست دستورها** — همهٔ مراحل روی یک کانتینر `postgres:15` موقت اجرا شد: بکاپ، برگشت روی دیتابیس زنده، برگشت فایل‌ها و تست ماهانه. سه ایراد پیدا و رفع شد: مسیر `/tmp` در `pg_dump -f`، نام والیوم، و نبود تست خالی نبودن.

### 📱 ریز گردش حساب: فهرست کارتی در موبایل و دکمهٔ «عملیات»
- **زیر ۶۴۰px جدول به کارت تبدیل می‌شود** — هر تراکنش یک کارت است: ردیف بالا نشانهٔ سند و تاریخ، یک خط شرح، و سه مبلغ بدهکار/بستانکار/مانده با برچسب. اسکرول افقی لازم نیست.
- **دکمهٔ «عملیات» جای دو دکمه** — «چاپ کاردکس» و «دانلود اکسل» به یک منوی شیشه‌ای رفتند تا در تبلت و پنجرهٔ کوچک‌تر از صفحه بیرون نزنند. منو با کلیک بیرون یا Escape بسته می‌شود.
- **بدنهٔ جدول** یک کادر اسکرول با سرستون ثابت دارد؛ در دسکتاپ همهٔ ستون‌ها یک‌جا دیده می‌شوند.

### 🎨 صفر شدن هگز خام در سه فایل آخر
- **`lib/themeTokens.ts`** تازه: `BRAND_COLOR` (رنگ پیش‌فرض برند)، `PWA_INK` (پس‌زمینه و تم مانیفست نصب) و `PRINT_INK` (کاغذ و متن کارت چاپی).
- `store/brandingStore.ts` و `utils/printCard.ts` از همین سه گروه می‌خوانند.
- `utils/themeConfig.ts` کلاس `bg-[#101D35]` را با توکن `bg-nx-navy` عوض کرد (همان رنگ).
- بیرون از فایل‌های توکن (`palettes.ts`، `chartTokens.ts`، `moduleAccents.ts`، `themeTokens.ts`، `letterPrintStyles.ts` و JSONهای `design/tokens`) هیچ هگزی در کد فرانت نمانده است.

### 🎨 هگز خام در یازده فایل آخر هم صفر شد
- **فایل‌های پاک‌شده:** `ReportDesignerTab`، `LauncherPage`، `MessageTimeline`، `TableEditorPage`، `ReservationsPage`، `PurchaseRequestsPage`، `GoodsReceiptsPage`، `SecretariatPanel`، `CorrespondenceListPage`، `BookingsPage`، `SalesInvoicesPage`.
- **`CHART_STATUS` گسترش یافت** با `danger` و `neutral`؛ رنگ کارت‌های آماری این داشبوردها از همین نقش‌ها می‌آید.
- **`lib/moduleAccents.ts`** رنگ اکسنت نه کارت لانچر را نگه می‌دارد (رنگ‌ها عیناً همان قبلی‌اند).
- **`REPORT_INK`** در `lib/chartTokens.ts` کاغذ، مرکب، کادر و راهنمای چیدمان گزارش‌ساز را یک‌جا دارد.
- **حباب گفتگو** به `bg-nx-blue` / `bg-nx-cream` رفت؛ پالت نقشه هم از `CHART_HEATMAP_STEPS` می‌آید.

### 🎨 پایان رنگ خام و جمع‌شدن استایل چاپ
- **هشت فایل داشبورد و پنل ویجت به صفر هگز رسیدند** — `AdvancedAnalyticsPage`، `WidgetConfigPanel`، `DashboardBuilderPage`، `TradingDashboard`، `SalesDashboard`، `QualityControlPage`، `ManufacturingDashboard` و `OfficialLetterPrintModal`.
- **توکن‌های تازه** — `CHART_INK.light.gridLine` برای خط راهنمای نمودار و `CHART_STATUS` برای رنگ‌های وضعیت داشبوردهای قدیمی. پالت ستونی SVG از `CHART_PALETTE` می‌آید.
- **`pages/office/letterPrintStyles.ts`** — همهٔ اندازه‌ها و رنگ‌های چاپی نامه در یک فایل‌اند: `MM_TO_PX`، `LETTER_INK`، `letterFont`، `sheetStyle`، `letterheadLayerStyle`، `elementBoxStyle`، `ruleStyle` و `frameStyle`. فرمول تکراری `0.3528 × zoom` از بدنهٔ صفحه حذف شد.

### ♿ نام خوانا برای دکمه‌های آیکونی و آخرین تأیید بومی
- **۵۷ دکمهٔ فقط-آیکون `aria-label` گرفتند** — اسکن دقیق (آگاه به آکولاد) ۵۷ مورد نشان داد، نه ۳۸. برچسب‌ها فارسی و کارمحورند: حذف، بستن، ویرایش، بروزرسانی، صفحهٔ قبل/بعد، بازگشت، ترازبندی، بزرگ/کوچک‌کردن نمای طرح. سه دکمه هم که فقط نشانهٔ `✕` داشتند نام خوانا گرفتند. اسکن دوباره: صفر دکمهٔ بدون نام.
- **آخرین `window.confirm` حذف شد** — بایگانی کارت در `BoardsPage` حالا `confirmAction` کیت را با عنوان «بایگانی کارت» و دکمهٔ تأیید «بایگانی» باز می‌کند. هیچ `window.confirm` واقعی در `frontend/src` نمانده است.
- **ابزار آدیت** — `tools/scan_icon_buttons.py` دکمه‌های بدون نام را پیدا می‌کند تا در آدیت‌های بعدی دوباره شمرده شوند.

### 👤 کارت شیشه‌ای منوی حساب کاربری
- **منوی حساب کاربری مثل کارت صفحهٔ ورود شیشه‌ای شد** — از `Glass` کتابخانه استفاده می‌کند، گوشهٔ نرم دارد و سایه می‌اندازد.
- **متن‌های زشت‌تر و بزرگ‌تر** — نام کاربر ۱۴px، ایمیل/نام کاربری ۱۲px و دو گزینهٔ منو ۱۴px با ارتفاع لمسی ۴۴px. قبلاً ۱۰–۱۲px بود و در موبایل خواندنش سخت بود.
- **تراکم شیشه برای متن** — کلاس تازهٔ `nx-glass-menu` سطح را از ۱۸٪ به حدود ۹۰٪ مات می‌برد، که متن روی صفحه‌های شلوغ خوانا می‌ماند (حالت تیره هم دارد).
- **عرض واکنش‌گرا** — عرض ۱۶rem و سقف `100vw - 1.5rem`، تا در گوشی از لبهٔ صفحه بیرون نزند.

### 🧾 ریز گردش حساب: عرض مودال و خوانایی جدول
- **عرض مودال‌های عریض برمیگردد** — قاعدهٔ `nx-dialog-wide` با قاعدهٔ زمان‌اجرای Glisse روی `<dialog>` یکسان بود و همیشه می‌باخت؛ هر مودال عریض روی همان عرض پیش‌فرض ۵۲۰px می‌ماند. الان عرض از متغیر خود Glisse (`--lg-modal-width`) و از خود `<dialog>` هم داده می‌شود. همان ایراد برای `nx-dialog-studio` هم رفع شد.
- **جدول ریز گردش بازچینی شد** — ستون‌های «ردیف» و «تأییدکننده» حذف و شمارهٔ سند و تأییدکننده زیر همان سطر سند رفت. ستون شرح یک خط با نقطه‌چین (`truncate` + `title`) شد؛ قبلاً `truncate` روی خود سلول اثر نداشت و جدول را بی‌اندازه پهن می‌کرد.
- **مبالغ در یک نگاه** — ستون‌های بدهکار، بستانکار و مانده کوچک‌تر و با `tabular-nums` شدند؛ مبلغ مانده بدون واژهٔ «ریال» و با یک یادداشت «همهٔ مبالغ به ریال است» بالای جدول.
- **اسکرول دوطرفه با سرستون ثابت** — بدنهٔ جدول یک کادر اسکرول با ارتفاع محدود است، سرستون بالا و جمع پایین می‌چسبند.

### 🎨 یک فایل برای رنگ نمودارها
- **`lib/chartTokens.ts`** — رنگ نمودارها در یک فایل با نام نقش‌محور جمع شد: `CHART_SERIES`، `CHART_PALETTE`، `CHART_PALETTE_ERP`، `CHART_INK.light/dark`، `CHART_TOOLTIP_DARK` و رمپ‌های هیت‌مپ. نمودار ECharts روی کانواس می‌کشد و کلاس Tailwind نمی‌خواند، پس رنگ‌ها رشته‌اند.
- **حذف ۱۷۰ هگز خام** — در `ChartWidget`، `BillingDashboardPage` و `ManagementDashboardPage` دیگر هگز خامی نیست؛ همه از توکن‌های بالا می‌آید. مقدارها یکی ماند، جز برچسب‌های حالت تیرهٔ صفحهٔ صدور که یک درجه روشن‌تر شد.
- **`utils/palettes.ts` استثناست** — پالت‌های انتخابی کاربر (گوگل، نئونی، …) خودشان رنگ‌اند.
- **نام توکن‌ها با کاری که می‌کنند یکی شد** — دو نقش تازه اضافه شد: `CHART_INK.dark.raised` برای سطح شناور (پس‌زمینهٔ توست نمودار) و `CHART_INK.light.labelSoft` برای برچسب درجه‌دوم. جاهایی که پس‌زمینه یا متن از توکن `grid`/`border` می‌گرفتند به همین دو نقش رفتند. مقدار رنگ‌ها تغییر نکرد.

### 🗂 سه حالت فهرست‌ها: بارگذاری، خالی، خطا
- **`ListSkeleton` در کیت** — چند ردیف اسکلت هم‌شکل ردیف واقعی، تا فهرست هنگام رسیدن داده نپرد.
- **`ErrorState` در کیت** — پیام خطا با دکمهٔ «تلاش دوباره»؛ برای بارگذاری اولیهٔ فهرست، جایی که توست تنها صفحهٔ خالی می‌گذارد.
- **اعمال در چهار فهرست** — قراردادها، یادآورها، درخواست‌های مرخصی/ماموریت و کارتابل نامه‌ها حالا اسکلت هنگام بارگذاری، بلوک خطا با تلاش دوباره و `EmptyState` با یک اقدام نشان می‌دهند (ثبت مورد جدید، پاک کردن جستجو یا انتخاب بخش دیگر).

### 🚨 خطای فیلد در فرم‌های پرتکرار
- **فیلد عامل خطا خودش را نشان می‌دهد** — در «درخواست مرخصی/ماموریت» (`StaffRequestsPage`)، «قفل طراحی داشبورد» (`DesignLockModal`)، «صدور صورت‌حساب» (`BillingIssuePage`) و «دبیرخانه‌ها» (`SecretariatPanel`) اعتبارسنجی فقط با توست نبود؛ حالا فیلد نادرست عنوان قرمز، پیام زیر خود و یک تکان کوتاه می‌گیرد. پیام توست هم می‌ماند. خطای تایپ با `Field` (`error`/`shakeKey`) و در صفحهٔ صدور با جزء محلی `FieldError` روی همان کلاس انیمیشن نشان داده می‌شود.
- **برچسب فیلدهای بدون عنوان** — دو ورودی تاریخ و دو ورودی نام/کد دبیرخانه برچسب ثابت گرفتند تا پیام خطا جای مشخصی داشته باشد.
- **باقی‌مانده** — ۲۰ پیام در ۱۸ فایل دیگر هنوز فقط توست دارند؛ در `docs/UIUX-AUDIT.md` فهرست شده‌اند.

### 👆 اندازهٔ هدف لمسی روی موبایل (۴۴px)
- **کنترل‌های کیت روی صفحهٔ لمسی ۴۴px می‌شوند** — Glisse ارتفاع هر کنترل را از `--lg-control-size` می‌سازد (sm = ۲۸px، md = ۳۲px). در `@media (pointer: coarse)` این متغیر برای دکمه، ورودی، انتخاب، ترکیب‌باکس، نوار تب و استپر روی ۴۴px تنظیم شد و دکمهٔ پر (اقدام اصلی) روی ۴۸px. در دسکتاپ همان اندازه‌های قبلی می‌ماند.
- **فیلدهای متنی ۴۴px** — ورودی و انتخاب بومی با `min-height: 44px` هم‌اندازهٔ کیت شدند.
- **دکمه‌های فقط-آیکون دست‌ساز** — هر `button` که تنها یک آیکون دارد، در حالت لمسی هدف مربعی ۴۴px می‌گیرد.

### 🎨 مرجع طراحی، آدیت UI/UX و اصلاح کنتراست رنگ‌ها
- **مهارت مرجع طراحی** — `.agents/skills/uiux-masterclass/SKILL.md` قوانین عملی این پروژه را نگه می‌دارد (فقط کیت مشترک، فقط توکن، گرید ۸، کف متن ۱۲px، WCAG AA، هدف لمسی ۴۴px، RTL منطقی) و سند کامل مستر کلاس ۲۰ روزه در `reference/masterclass-20day.md` است.
- **گزارش آدیت** — `docs/UIUX-AUDIT.md` با اندازه‌گیری کد روی ۲۲۷ فایل و ۱۴۱ صفحه: گرید ۸ پاس، کنتراست، اندازهٔ لمس، خطای فیلد، بارگذاری و حالت خالی ناقص.
- **توکن `nx-muted`** — از `#6B7280` به `#616975`: ۵٫۵۵:۱ روی سفید و ۵٫۰۱:۱ روی کرم (پیش‌تر روی کرم ۴٫۳۷ بود و از AA می‌افتاد). رنگ متن ثانویهٔ همهٔ صفحه‌ها با همین توکن درست شد.
- **رنگ برند آبی** — پیش‌فرض `--nx-blue` از `#3678F6` به `#2563EB`: متن سفید روی دکمهٔ اصلی ۵٫۱۷:۱ (پیش‌تر ۴٫۰۶) و متن آبی روی سفید هم ۵٫۱۷. رنگ سازمان از تنظیمات برندینگ همچنان آن را بازنویسی می‌کند.
- **توکن تازهٔ `nx-teal-ink` (`#0B7F71`)** — برای متن سبزآبی و سطح‌های توپر آن. `#24C6B2` روی سفید ۲٫۱:۱ بود. در حالت تیره رنگ روشن قبلی حفظ می‌شود (`dark:text-nx-teal`).
- **یکدست‌سازی متن ثانویه** — ۷۶۸ مورد `text-nx-mist` (رنگ جداکننده، ۲٫۱:۱ روی سفید) به `text-nx-muted dark:text-nx-mist` تبدیل شد؛ صفحه‌های تیره و مقادیر شفاف (`/60`) دست‌نخورده ماندند.
- **متن قرمز و نارنجی** — ۴۳ مورد `text-nx-danger-500` (۳٫۷۶:۱) به `danger-600` (۴٫۸۳:۱) و ۱۲ مورد `text-nx-warning-500` (۲٫۱۵:۱) به `warning-700` رفت.
- **توست‌ها** — پس‌زمینهٔ خطا `danger-600` و پس‌زمینهٔ موفقیت `nx-teal-ink` شد تا متن سفید رویشان AA بماند.

## [Unreleased] — December 11, 2026

### 🗂 صفحهٔ بردها: کارت‌های رنگی، تصویر جلد و مدیریت ستون‌ها
- **نمای کارتی بردها** — صفحهٔ `/erp/office/boards` با فهرست کارت‌های برد باز می‌شود، نه با باز شدن خودکار برد اول. هر برد یک کارت رنگی (پنج رنگ چرخشی، روشن و تیره) با تصویر جلد یا نشان جای‌خالی، نام، دامنهٔ دسترسی، توضیح، شمار کارت و عضو دارد؛ کلیک روی کارت برد را باز می‌کند و دکمهٔ «همه بردها» به فهرست برمی‌گردد.
- **تصویر جلد برد (`TaskBoard.cover_image`)** — ادمین برد در «تنظیمات برد» تصویر را انتخاب یا حذف می‌کند. بارگذاری با `PATCH /api/v1/office/boards/<id>/` و فیلد `cover_image` انجام می‌شود؛ فقط JPG/PNG/WEBP/GIF تا ۵ مگابایت پذیرفته و با Pillow بررسی می‌شود و پیام خطای «فرمت تصویر» برای فایل نامعتبر برمی‌گردد. حذف با `{"clear_cover": true}`.
- **دیالوگ ستون** — ساخت و تغییر نام ستون با `ColumnDialog`؛ جابه‌جایی ستون با کشیدن یا دکمه‌های کناری و ذخیرهٔ ترتیب در اندپوینت تازهٔ `POST /api/v1/office/boards/<id>/columns/reorder/`.
- **محافظ حذف ستون** — ستون دارای کارت حذف نمی‌شود؛ دکمه غیرفعال می‌شود و دلیل آن زیر همان ستون نوشته می‌شود.
- **فیلد زمان کارت** — ساعت کارت با ورودی بومی `type="time"` کیت (مثل فرم صدور صورت‌حساب) ثبت می‌شود، به جای دو سلکتور ساعت و دقیقه.
- **ذخیرهٔ تنظیمات بدون باز شدن برد** — ذخیرهٔ «تنظیمات برد» از فهرست، کاربر را به داخل برد نمی‌برد؛ در همان فهرست می‌ماند و کارت برد با اطلاعات تازه به‌روز می‌شود. فقط بردِ از قبل باز، نمای خودش را تازه می‌کند.
- **مهاجرت** — `office.0012_taskboard_cover_image` (اعمال‌شده).

### 🔒 قفل طراحی داشبورد روی کیت و رفع خطای ترتیب هوک‌ها
- **دیالوگ قفل طراحی (`DesignLockModal`)** — با `Dialog`، `Button`، `Field`، `Surface` و `StatusPill` کیت بازنویسی شد و ظاهر دست‌ساز قبلی حذف شد.
- **رفع خطای ترتیب هوک‌ها** — `useActionLock` پیش از بازگشت زودهنگام کامپوننت صدا زده می‌شود؛ پیش از این تغییر وضعیت قفل می‌توانست خطای «Rendered more hooks than during the previous render» بدهد.
- **قفل روی خود داشبورد (`DashboardBuilderPage`)** — کاشی‌های قفل‌شده دکمهٔ قفل دارند و همان دیالوگ را باز می‌کنند؛ سرصفحهٔ گذرواژهٔ نشست هم پس از رفرش صفحه بازمی‌گردد.
- **بازبینی کامل `react-hooks/rules-of-hooks`** — همهٔ `frontend/src` بررسی شد و هیچ خطای ترتیب هوک باقی نمانده است.

### 💬 پیام‌رسان: سوکت واقعی در محیط توسعه و تب آرشیو
- **پروکسی سوکت در Vite (`vite.config.ts`)** — مسیر `/ws` با `ws: true` به بک‌اند وصل شد؛ پیش از این آدرس `ws://localhost:3000/ws/messaging/` به سرور توسعه می‌رسید و اتصال برقرار نمی‌شد.
- **ورود با توکن برای سوکت (`asgi.py` و `messagingStore.ts`)** — مرورگر نمی‌تواند هدر `Authorization` روی سوکت بگذارد، پس توکن JWT در `?token=` فرستاده می‌شود و میان‌افزار تازهٔ `JWTAuthMiddleware` کاربر را از همان توکن می‌شناسد. بدون توکن، اتصال با `403` رد می‌شود.
- **بستن درست سوکت** — بستن سوکت هنگام ترک صفحه دیگر خطای «WebSocket is closed before the connection is established» نمی‌دهد و اتصال دوباره زمان‌بندی نمی‌کند.
- **تب «آرشیو» در فهرست گفتگوها** — گفتگوی آرشیوشده از تب‌های «همه/مستقیم/گروه‌ها» بیرون می‌رود، در تب «آرشیو» دیده می‌شود، گزینهٔ «بازگردانی از آرشیو» دارد و هر تغییر پیام موفقیت یا خطا نشان می‌دهد. اگر گفتگوی باز آرشیو شود، صفحهٔ گفتگو بسته می‌شود.
- **جا شدن چهار تب در نوار کنار** — `FilterTabs` پراپ `tabWidth` گرفت و تب‌های فهرست گفتگوها روی ۸۴ پیکسل تنظیم شدند؛ پیش از این چهار تب در ستون ۳۶۰ پیکسلی جا نمی‌شدند و تب «همه» بریده می‌شد.
- **پاک‌سازی خطاهای ESLint در `messagingStore.ts`** — دو بلوک `catch` خالی توضیح گرفتند تا فایل بدون خطای `no-empty` لینت شود.

## [Unreleased] — December 9, 2026

### 🗂 بردهای وظایف تیمی (شبیه WeKan) در اتوماسیون اداری
- **برد، ستون و کارت (`TaskBoard`، `BoardColumn`، `BoardCard`، `BoardMember`، `BoardCardComment`، `BoardTimeEntry`، `BoardCardEvent`)** — هر برد یک واحد یا تیم دارد و ستون‌های «در انتظار / در انجام / انجام‌شده» به‌طور پیش‌فرض ساخته می‌شوند. کارت مسئول، اولویت، سررسید شمسی، برآورد زمان، نظر و تاریخچه دارد.
- **دسترسی نقش‌محور** — مدیرعامل، قائم‌مقام، مدیر اداری و ادمین همهٔ بردها را می‌بینند و مدیریت می‌کنند؛ مدیر واحد و تیم فقط برد واحد/تیم خود را و کارکنان فقط بردهای عضویتشان و کارت‌های واگذارشده را. ساخت برد از API هم برای همین مدیران مجاز است.
- **ترکینگ زمان** — تایمر شروع/توقف روی هر کارت (یک تایمر باز برای هر کاربر) به‌همراه ثبت دستی دقیقه و توضیح؛ گزارش زمان به تفکیک کاربر و کارت در همان صفحه. تایمرهای بیش از ۱۲ ساعت باز، خودکار در کار زمان‌بندی‌شده بسته می‌شوند.
- **یادآوری سه‌کانالی** — کار Celery ساعتی `office.remind_board_cards` برای کارهای نزدیک سررسید و عقب‌افتاده: اعلان داخلی (فید اعلانات)، ایمیل در صورت تنظیم `EMAIL_HOST`، و پیام مستقیم در پیام‌رسان داخلی (اوربیت). هر سررسید فقط یک بار یادآوری می‌شود و یادآوری عقب‌افتاده حداکثر هر ۲۴ ساعت است.
- **صفحهٔ `/erp/office/boards` (`pages/office/BoardsPage.tsx`)** — کشیدن کارت بین ستون‌ها، ساخت برد و ستون، مدیریت اعضا و نقش مدیر برد، نمای «کارهای من» و «گزارش زمان»، همه روی کیت Glisse.
- **اندپوینت‌ها** — `boards/`، `boards/meta/`، `boards/my-tasks/`، `boards/report/`، `boards/<pk>/members/`، `boards/<pk>/columns/`، `boards/<pk>/cards/`، `cards/<pk>/`، `cards/<pk>/move/`، `cards/<pk>/comments/`، `cards/<pk>/time/` و `cards/<pk>/time/start|stop/`؛ اعلان کارت با `target_type=office_board_card` به همین صفحه هدایت می‌شود.
- **تنظیمات ایمیل** — `EMAIL_HOST`، `EMAIL_PORT`، `EMAIL_HOST_USER`، `EMAIL_HOST_PASSWORD`، `EMAIL_USE_TLS` و `DEFAULT_FROM_EMAIL` در `settings.py` و `.env.example`. اگر خالی بمانند، ارسال ایمیل انجام نمی‌شود و بقیهٔ کانال‌ها کار می‌کنند.
- **مهاجرت** — `office.0011_board_tasks` (پس از به‌روزرسانی، `dev.bat migrate` را بزنید).

### ⚙️ تکمیل صفحهٔ تنظیمات و تب‌های آن
- **پیش‌نمایش واقعی برندینگ** — رنگ‌های انتخاب‌شده همان لحظه به‌صورت متغیرهای CSS روی کل سیستم اعمال می‌شوند و پنل کنار فرم هم نمونهٔ همین دو رنگ را نشان می‌دهد؛ اگر بدون ذخیره از تب خارج شوید، رنگ‌های ذخیره‌شده برمی‌گردند.
- **دسترسی کیبورد به کارت ماژول‌ها** — هر کارت حالا با Tab فوکوس می‌گیرد و با Enter یا Space همان کار کلیک را انجام می‌دهد. خود کارت تنها کنترل است (`role="switch"` با `aria-checked`) و سوییچ درونی فقط ظاهر و حالت را نشان می‌دهد و از چرخهٔ فوکوس بیرون است؛ پس صفحه‌خوان و کاربر کیبورد فقط یک کنترل می‌بینند. پیش از این فقط سویچ داخلی با کیبورد کار می‌کرد.
- **جستجو و شمارش ماژول‌ها** — باکس جستجوی کیت بالای گرید آمد و زیر عنوان «۱۴ از ۲۱ ماژول فعال است» نوشته می‌شود؛ جستجوی بی‌نتیجه `EmptyState` نشان می‌دهد.
- **تب باز در آدرس صفحه** — تنها منبع تب، پارامتر `?tab=` است. لینک‌های عمیق مثل `/erp/settings/secretariats` با `Navigate replace` به همان پارامتر تبدیل می‌شوند، پس آدرس نوار نشانی و تب باز هیچ‌وقت با هم نمی‌خوانند. پیش از این هر لینک و هر رفرش روی «مدیریت ماژول‌ها» می‌افتاد.
- **اعضای تیم در ساختار سازمانی** — دیالوگ «اعضای تیم» با افزودن و حذف عضو از همان‌جا؛ هر عضو از طریق فیلد `team` کاربر با `PATCH /auth/users/<id>/` ثبت می‌شود و به اندپوینت تازه نیاز نبود.
- **تب کاربران روی کیت** — کارت‌های آمار، لیست کاربران، تاریخچه تغییرات و مدیریت نقش‌ها روی `Surface`، `PageHeader`، `EmptyState` و `Skeleton` رفتند و عنوان صفحهٔ تکراری با پدینگ مضاعف برداشته شد (`embedded`).
- **تب فونت‌ها و گزارش‌ساز** — فونت‌ها روی `Surface`/`Field`/`Skeleton`/`EmptyState` رفتند و رنگ‌های `slate` در چهارچوب گزارش‌ساز (نوار ابزار، پنل‌ها، تنظیمات) به توکن‌های `nx` تبدیل شدند؛ خود برگهٔ A4 عمداً سپید و خاکستری ماند چون کاغذ را شبیه‌سازی می‌کند.

### 🔔 اعلانات روی کیت و ترتیب کارت‌های لانچر

- **صفحهٔ اعلانات روی کیت** — `NotificationsPage` دیگر کارت، تب، دکمه و حالت خالی دست‌ساز ندارد. سرصفحه با `PageHeader`، نوار فیلتر با `Surface`/`FilterTabs`/`SearchInput`، هر اعلان با `Surface` و «Tag» آن با `StatusPill` ساخته می‌شود و حالت خالی `EmptyState` است. در بارگذاری، `Skeleton` ردیف‌ها را نشان می‌دهد.
- **ترتیب دستی کارت‌های لانچر توسط ادمین** — ادمین هر کارت را می‌کشد و روی کارت دیگر رها می‌کند. ترتیب روی سرور در فیلد تازه‌ی `Company.launcher_order` ذخیره می‌شود (`GET`/`PUT /api/v1/auth/launcher-order/`) و همهٔ کاربران همان چیدمان را می‌بینند. کشیدن فقط وقتی روشن است که فیلتر و جستجو خاموش باشند. کارت‌هایی که در ترتیب ذخیره‌شده نیستند، بعد از بقیه می‌مانند.

### 🎨 کیت رابط کاربری مشترک روی Glisse (Liquid Glass) و یکدست‌سازی کل سامانه
- **کیت واحد UI (`frontend/src/components/ui/index.tsx`)** — افزودن مجموعهٔ مشترک ساخته‌شده روی کتابخانهٔ `glisse` شامل `Button`، `Dialog`، `Modal`، `Select`، `ComboBox`، `SearchInput`، `Surface`، `SurfaceHeader`، `PageHeader`، `StatCard`، `StatusPill`، `Chip`، `SegmentedTabs`، `FilterTabs`، `FilterBar`، `ContextMenuArea`، `Field`، `Switch`، `EmptyState`، `Skeleton`، `TableLoading`، `Spinner` و `Progress`. تمام صفحات تنظیمات، اداری، CRM، مالی، BI و پیام‌رسان از همین قطعات ساخته می‌شوند و دکمه، کارت، تب و دیالوگ دست‌ساز باقی نمانده است.
- **واریانت `bare` در `Button`** — افزودن واریانت بومی و بدون شیشه برای ردیف‌ها و کارت‌های کلیک‌شدنی (نتایج جستجو، ردیف نامه، کارت آمار میزکار) تا این المان‌ها ظاهر دکمه نگیرند اما همچنان از کیت استفاده کنند.
- **منوی راست‌کلیک مشترک (`ContextMenuArea`)** — یک پیاده‌سازی واحد برای منوی ردیف گفتگو، ردیف پیام، کارت داشبورد و سرصفحه‌ها به جای چند منوی پراکنده.
- **نوار فیلتر تک‌خطی (`FilterBar` و `FilterTabs`)** — یکسان‌سازی نوار جستجو و فیلترهای CRM و اتوماسیون اداری در یک ردیف واحد با اسکرول افقی در عرض موبایل.
- **فیلدهای متنی بیرون از کیت** — فیلد موضوع و کادر متن نامه در پنجرهٔ «نامه جدید» و دو فیلد بازهٔ تاریخ در نوار فیلتر داشبوردهای BI کلاس دستی داشتند؛ هر سه به دستور فیلد کیت (`inputClass`) منتقل شدند تا با بقیهٔ فرم‌ها یک شکل باشند.
- **همهٔ فرم‌ها روی `inputClass`** — فیلدهای متنی، عددی و رمز گذرواژهٔ صفحه‌های اداری، تنظیمات، CRM، پیام‌رسان، منابع انسانی، گزارش‌ها، خدمات پس از فروش، حسابرسی، هوش مصنوعی و ابزارهای داده به دستور فیلد کیت منتقل شدند. تنها صفحه‌هایی که در هر دو تم تیره‌اند (مالی، خرید، انبار و تنظیمات LLM) فرم تیرهٔ خود را نگه داشتند.
- **چک‌باکس، اسلایدر و سوئیچ از کیت** — `Checkbox`، `Slider` و `Switch` از Glisse به کیت اضافه و از `components/ui` صادر شدند. هر ۱۸ چک‌باکس بومی (دسترسی نقش‌ها، اشتراک داشبورد، فیلترها، جدول پیامک، اعلان، دبیرخانه و گزارش‌ساز)، اسلایدر بازهٔ نوار فیلتر داشبورد و سه سوئیچ دست‌ساز پیکربندی ویجت جایگزین شدند؛ هیچ `<input type="checkbox">`، `<input type="range">` یا توگل `peer` در `frontend/src` نمانده است.
- **فعال‌سازی ماژول‌ها روی کارت و سویچ کیت (صفحهٔ تنظیمات)** — کارت‌های دست‌ساز و آیکون‌های `ToggleRight`/`ToggleLeft` جای خود را به کارت `Surface` و سویچ `Switch` کیت دادند. دکمهٔ «ذخیره تغییرات» حذف شد: هر بار روشن یا خاموش کردن یک ماژول همان لحظه روی سرور ذخیره می‌شود و اگر درخواست خطا بدهد، سویچ به وضعیت قبلی برمی‌گردد.
- **یکدست‌شدن همهٔ نشانگرهای لودینگ روی `Spinner` گلاسه** — هر آیکون چرخان دست‌ساز (`Loader2` و کلاس `animate-spin`) در ۱۵ فایل با `Spinner` کیت جایگزین شد: پوستهٔ برنامه، جستجوی همه‌جانبه، مدیریت پایگاه‌داده، اتصال خارجی، ورود فایل، داشبورد مدیریتی، پیام‌رسان، اعلانات، قراردادها، دبیرخانه، طراحی سربرگ، همگام‌سازی Google Sheets، کنسول SQL، سلامت Superset و ویرایشگر جدول. اندازه‌ها به سه اندازهٔ کیت (`sm`/`md`/`lg`) نگاشت شد، رنگ‌ها با `className` حفظ شد و هر نشانگر `aria-label` فارسی گرفت. در دکمه‌های بازخوانی، آیکون `RefreshCw` در حالت عادی ماند و فقط حالت در حال بارگذاری اسپینر شد.
- **حذف تمام دکمه‌های خارج از کیت** — `OfficialLetterPrintModal` (۲۵ دکمه)، `LetterTemplateSelector` (۳ دکمه)، `CorrespondenceListPage` (ردیف نامه با `bare`) و `WorkbenchPage` (کارت‌های آماری و ردیف نامه) به `Button` کیت منتقل شدند؛ هیچ تگ `<button>` دست‌ساز در این صفحات نمانده است.

### 🚚 بخش تأمین‌کنندگان در ماژول صورت‌حساب‌ها و یکدست‌سازی جستجو و سلکتورها
- **صفحهٔ تأمین‌کنندگان داخل ماژول صورت‌حساب‌ها (`BillingSuppliersPage`)** — مسیر جدید `/erp/billing/suppliers` در بخش مالی، دقیقاً کنار صفحهٔ پرداخت‌کنندگان (payers). این صفحه همان رکوردهای `finance.Supplier` را می‌خواند و مدیریت می‌کند، با مجوز ماژول صورت‌حساب‌ها (نه ماژول مالی).
- **اندپوینت‌های اختصاصی (`billing/urls.py`)** — `GET/POST /api/v1/billing/suppliers/` و `GET/PUT/PATCH/DELETE /api/v1/billing/suppliers/<pk>/`؛ جستجو روی نام، شناسه ملی و نوع خدمات؛ تغییر و حذف فقط برای دارندهٔ `can_manage_companies`.
- **فیلد «نوع خدمات» (`Supplier.service_type`)** — فیلد متنی جدید روی مدل تأمین‌کننده با مهاجرت `finance.0006_supplier_service_type` (اعمال‌شده) و حضور در سریالایزر، فرم و جدول هر دو صفحهٔ تأمین‌کنندگان. فعلاً دستی پر می‌شود و بعد از ساخت جدول خدمات به سلکتور چندگانه تبدیل می‌شود.
- **یکدست‌سازی همهٔ جستجوها روی کیت** — جستجوی سراسری (⌘K)، جستجوی جدول محوری داشبورد و جستجوی صفحهٔ نامه‌ها به `SearchInput` کیت منتقل شدند؛ هیچ باکس جستجوی دست‌ساز باقی نمانده است.
- **یکدست‌سازی همهٔ سلکتورها روی کیت** — هر ۳۳ سلکتور صفحه‌ها (فیلتر داشبوردها، پیکربندی ویجت، انتساب داشبورد و فیلتر سازمان) به `Select` کیت روی Glisse `Combobox` منتقل شدند؛ هیچ `<select>` بومی و هیچ `AntDSelect` در فرانت‌اند نمانده است. کامپوننت جدید `TagPicker` برای فیلدهای چندمقداری و پراپ `size` برای `ComboBox` اضافه شد.
- **حذف باکس جستجوی اضافه در صفحهٔ نامه‌ها** — باکس جداگانهٔ برچسب حذف شد چون اندپوینت از قبل نام برچسب را می‌جوید؛ به جای آن فیلتر «سازمان» از تأمین‌کنندگان فعال و برچسب‌های عمومی دبیرخانه پر می‌شود.
- **رفع خطای حذف تأمین‌کننده (۴۰۴)** — اگر رکورد پیش‌تر در تب یا نشست دیگری حذف شده باشد، صفحه دیگر روی خطا گیر نمی‌کند: پیام «این تأمین‌کننده از قبل حذف شده بود» نشان می‌دهد، ردیف کهنه را برمی‌دارد و فهرست را دوباره از سرور می‌خواند.

### 🏠 بازطراحی لانچر و ورود یکپارچه
- **لانچر جدید (`LauncherPage` و `pages/launcher.css`)** — چیدمان هیرو با آسمان آبی و تصویر مقصد (`public/launcher/`)، تایلهای ماژول شیشه‌ای، انتخاب‌گر ماژول، و نسخهٔ موبایل و تم تاریک هماهنگ با هویت سازمانی.
- **هدر و پوستهٔ یکپارچه (`AppShellLayout` و `AccountMenu`)** — هدر ثابت با منوی حساب کاربری (`AccountMenu`)، آواتار (`UserAvatar`) و شمارندهٔ کاربران آنلاین (`GET /api/v1/auth/online-users/`).

### 🔒 قفل نشست و اعلان‌های پس‌زمینه
- **قفل نشست (`SessionLockScreen` و `sessionLockStore`)** — قفل فوری صفحه با نگه‌داشتن وضعیت در `sessionStorage` (قفل پس از رفرش باقی می‌ماند) و بازگشایی با رمز کاربر؛ همراه با پخش زنگ هشدار (`notificationChime`) و شمارندهٔ خوانده‌نشده در عنوان تب.
- **کش درخواست‌های تکراری (`lib/apiCache.ts`) و قفل اکشن (`lib/useActionLock.ts`)** — کاهش درخواست‌های تکراری و جلوگیری از ثبت دوبارهٔ عملیات (دوبار کلیک) در فرم‌ها و دکمه‌های تأیید.

### 📬 اداری: مرخصی و ماموریت، رزرو هتل و امضای دیجیتال
- **فرم درخواست مرخصی و ماموریت (`StaffRequest`، `StaffRequestApproval` و `pages/office/StaffRequestsPage.tsx`)** — ثبت درخواست با نوع مرخصی/ماموریت، بازهٔ شمسی ساعتی و روزانه، حداقل و حداکثر ساعت مجاز از تنظیمات دبیرخانه (`StaffRequestMeta`)، گردش تأیید چند مرحله‌ای و وضعیت‌های در انتظار/تأیید/رد/لغو. مسیرها: `/erp/office/leave` و `/erp/office/missions`؛ اندپوینت‌ها: `staff-requests/`، `staff-requests/meta/`، `approve/`، `reject/` و `cancel/`.
- **فرم و چاپ رزرو هتل (`HotelReservationForm` و `HotelReservationView`)** — ثبت نام مسافران، تاریخ شمسی ورود و خروج، تعداد شب و اتاق (یک‌نفره/دونفره/سوئیت)، انتخاب خدمات (اقامت، صبحانه، ناهار، شام، VIP)، ملاحظات و تلفن تماس، با پیش‌نمایش و پرینت نامهٔ رسمی رزرو.
- **کتابخانهٔ امضا (`User.signature` و اندپوینت‌های `office/signatures/`)** — بارگذاری و حذف تصویر امضای هر کاربر و انتخاب خودکار صاحب امضا از ساختار سازمانی در سربرگ نامه.
- **شمارهٔ تماس کاربر (`User.phone`)** و ورودی شماره با نرمال‌سازی ارقام فارسی/عربی (`lib/phone.ts`).
- **انتخاب‌گر ساختاری کاربران (`HierarchicalUserSelect` و `CounterpartyOrgInput`)** — انتخاب گیرنده بر اساس چارت سازمانی و طرف حساب با جستجوی زنده.

### 💬 پیام‌رسان: کانال اطلاع‌رسانی و مدیریت اعضا
- **کانال اطلاع‌رسانی (`Conversation.kind = CHANNEL`، `messaging/0002_conversation_kind_channel`)** — ایجاد کانال فقط برای مدیران سازمان (`admin`, `ceo` یا دارندهٔ `can_manage_users`)، انتشار پیام فقط برای `OWNER`/`MODERATOR`/مدیر، و برچسب‌گذاری کانال در فهرست گفتگوها.
- **مدیریت نقش اعضا** — ارتقا و عزل ادمین/مدیر گروه از طریق `PATCH /api/v1/messaging/conversations/<id>/members/<user_id>/`.
- **دیالوگ افزودن عضو** — حذف اعضای فعلی از فهرست هم در سرور (`?exclude=`) و هم در کلاینت، جستجو با تأخیر ۲۵۰ میلی‌ثانیه، لیست با ارتفاع ثابت و اسکرول مستقل برای دایرکتوری‌های بزرگ.
- **متادیتای فهرست گفتگوها** — برای کانال/گروه به جای «آخرین بازدید» برچسب کانال و «N عضو» در همان خط و همان عرض موبایل نمایش داده می‌شود؛ «آخرین بازدید» فقط برای گفتگوی مستقیم رندر می‌گردد.

### 🗄 مهاجرت‌ها (همه اعمال‌شده)
- `accounts.0014_user_signature`، `accounts.0015_user_is_office_manager`، `accounts.0016_user_phone`.
- `office.0008_correspondence_extra_data`، `office.0009_correspondence_draft_alert_sent_and_more`، `office.0010_staffrequest_staffrequestapproval_and_more`.
- `messaging.0002_conversation_kind_channel`.
- `finance.0006_supplier_service_type`.
- بررسی وضعیت: `manage.py migrate` → «No migrations to apply»؛ `manage.py makemigrations --check` → «No changes detected».

## [Unreleased] — December 1, 2026

### 📝 اتوماسیون اداری، استودیو طراحی درگ‌اند‌دراپ سربرگ و خروجی PDF
- **ادیتور بصری Drag & Drop نامه سربرگ‌دار (`OfficialLetterPrintModal` و `letter_pdf.py`)** — طراحی بوم A4 عمودی (`210×297 mm`) مشابه گزارش‌ساز با خط‌کش میلی‌متری، جابه‌جایی و تغییر اندازه زنده تمام اجزا (شماره نامه، تاریخ، پیوست، موضوع، متن، امضا/مهر و باکس‌های دلخواه)، انتخاب فونت رسمی (`B Nazanin`، `B Titr`، `B Mitra`، `Vazirmatn`)، ذخیره و بازنشانی چیدمان از طریق `/api/v1/office/letterhead-design/`.
- **خروجی PDF و پرینت در لحظه با فایل موقت سرور (`POST /api/v1/office/correspondence/<pk>/pdf/`)** — تولید فایل PDF رسمی بر اساس چیدمان زنده روی سرور؛ در حالت پرینت در لحظه (`temp_print`) ابتدا فایل PDF موقت ساخته و استریم می‌شود و بلافاصله پس از اتمام ارسال پاسخ (`_AutoDeleteTempFile`) از سرور حذف می‌گردد.
- **قالب‌های آماده و آپلود سربرگ اداری (`LetterTemplate` و `BillingLetterheadTab`)** — پشتیبانی از ایجاد/انتخاب قالب‌های آماده نامه صادره، ویرایش سریع متن، حذف واژه‌های تکراری (`به:`، `موضوع:` و رونوشت)، پشتیبانی از آپلود گرافیک سربرگ، و فونت رسمی `B Nazanin` در پرینت‌های کارتی.
- **خواندن پویای صاحبان امضا از ساختار سازمانی (`resolve_org_signatories`)** — دریافت خودکار نام مدیرعامل (**محمدرضا یزدان پناه**)، رئیس هیئت مدیره، قائم‌مقام و مدیران واحدها/تیم‌ها از ساختار سازمانی دیتابیس به همراه امکان بارگذاری اسکن امضا.
- **گردش نامه، برچسب‌ها و ارجاعات (`CorrespondenceDetailPage` و `SecretariatPanel`)** —
  - ثبت و نمایش **فقط اولین دانلود/مشاهده هر پیوست** در گردش نامه برای جلوگیری از تکرار شمارنده.
  - اصلاح عنوان «دستور / هامش» در ارجاعات به **«دستور:»** و نمایش کامل ارجاع‌دهنده، گیرنده و عملیات.
  - امکان **افزودن و حذف برچسب‌های عمومی** به صورت مجزا از برچسب‌های بخش‌نامه در تنظیمات دبیرخانه (`SecretariatPanel`).

### 🔐 نقش رئیس هیئت مدیره (`chairman`)، یادآورهای شخصی و لاگ اعلانات
- **افزودن سمت رئیس هیئت مدیره (`chairman`)** — تعریف نقش رسمی `chairman` در مدل کاربر (`accounts.0013`) و سراسر سیستم با دسترسی‌های مشابه نقش سهامدار (دسترسی اختصاصی به داشبوردهای هوش تجاری و چت محدود به مدیران ارشد بدون پیوست اسناد/تراکنش).
- **شخصی‌سازی کامل یادآورها (`OfficeReminder` و یادآور صورت‌حساب)** — محدودسازی مشاهده، ویرایش و ارسال یادآورها صرفاً به خود صاحب یادآور و **درخواست‌کننده / صادرکننده صورت‌حساب** (حذف ارسال گروهی برای مالی و سایر مدیران)، به همراه رفع باگ قفل PostgreSQL (`select_for_update(of=('self',))`) و فیلدهای `OfficeReminder` در `generation.py`.
- **لاگ اعلانات کل سیستم مختص ادمین کل (`GET /api/v1/dashboards/notifications/system-log/`)** — افزودن تب و اندپوینت لاگ اعلانات تمامی کاربران منحصراً برای ادمین کل سیستم (`role='admin'` یا `is_superuser`).

### 💰 مالی و 💬 پیام‌رسان
- **رفع خطای سراسری `403 Forbidden` هنگام انقضای توکن JWT (`authentication.py`, `settings.py`, `client.ts`)** — افزودن `authenticate_header` (`Bearer`) و قرار دادن `AuditedJWTAuthentication` پیش از `SessionAuthentication` در `DEFAULT_AUTHENTICATION_CLASSES` تا توکن منقضی/نامعتبر به جای `403` کد استاندارد `401 Unauthorized` برگرداند، و جلوگیری از ارسال هدر `Authorization` در مسیرهای عمومی مانند `/auth/branding/public/` به همراه خروج خودکار و هدایت به `/login`.
- **کارت جمع کل / مبلغ نهایی در جزئیات صدور صورت‌حساب (`BillingIssuePage`)** — نمایش جمع کل ریالی ردیف‌ها در بالای مودال پیش‌نمایش درخواست صدور.
- **نمایش درون‌حبابی تصاویر در پیام‌رسان (`MessageTimeline`)** — رندر مستقیم تصاویر پیوست‌شده در متن چت همراه با پیش‌نمایش تمام‌صفحه و پشتیبانی از `inline=1` در دانلود فایل.

## [Unreleased] — November 29, 2026

### 🛠️ رفع جامع ۱۳ باگ و بهبودهای یکپارچگی مالی، نقش‌ها، پیام‌رسان و هوش تجاری
- **پیش‌نمایش تفصیلی پیش از تأیید صدور صورت‌حساب (`BillingIssuePage`)** — ایجاد کارت و مودال پیش‌نمایش جامع برای مدیران با قابلیت بررسی نام صادرکننده، شماره نامه، تاریخ شمسی، جدول اقلام مسافران و خدمات، و دکمه‌های مستقیم تأیید و رد درخواست صدور.
- **فعال‌سازی پیام‌رسان برای تمامی نقش‌های غیرمدیریتی (`UserDirectoryView`)** — رفع محدودیت‌های دایرکتوری کاربران و انتساب پیش‌فرض شرکت برای کاربران جدید، جهت برقراری ارتباط دوطرفه میان کلیه پرسنل سازمان در پیام‌رسان اربیت.
- **تفکیک دسترسی آمار داشبورد از صورت‌حساب تفصیلی** — امکان مشاهده شاخص‌ها و ارقام کلی مالی در داشبورد برای کلیه پرسنل، و قفل نمودن صورت‌حساب تفصیلی و کاردکس مشتریان (`PayerStatementModal`) صرفاً برای مدیران داخلی سازمان.
- **دسترسی نقش سهامدار (`shareholder`) به داشبورد هوش تجاری** — اصلاح سطوح دسترسی، ماژول‌ها و روت‌ها جهت هدایت مستقیم سهامدار به داشبورد هوش تجاری و محافظت از ماژول‌های عملیاتی ERP.
- **افزودن نقش قائم مقام (`deputy`) و رفع خطای ذخیره‌سازی نقش‌های سفارشی** — اضافه شدن نقش رسمی قائم‌مقام به مدل کاربر و تعاریف سیستم، افزایش طول فیلد نقش به ۵۰ کاراکتر (`accounts.0012`) و حل خطای ذخیره و اعتبارسنجی کاربران در نقش‌های سفارشی (`CustomRole`).
- **اصلاح فرآیند و پیام حذف صورت‌حساب و آزادسازی شماره** — جایگزینی پیام ابطال گیج‌کننده با فرآیند حذف واقعی صورت‌حساب، ثبت کامل رویداد در لاگ حسابرسی (`BillingAuditEntry` و `AuditLog`)، پاکسازی فایل‌ها و یادآورهای وابسته، و آزادسازی شماره صورت‌حساب جهت استفاده مجدد در صدورهای بعدی (`release_numbers`).
- **ثبت خودکار یادآور پیگیری پرداخت در کارتابل یادآورها** — ایجاد خودکار رکورد `OfficeReminder` هنگام صدور صورت‌حساب‌های دارای تاریخ یادآور پرداخت (`payment_reminder_at`).
- **نمایش ۱۰۰٪ شمسی تاریخ‌های پرداخت (`BillingPaymentsPage`)** — افزودن فیلد `payment_date_jalali` در سریالایزر پرداخت‌ها و نمایش تاریخ‌های پرداخت به شمسی در جدول پرداخت‌ها.
- **محدودسازی پیام‌رسان سهامداران به مدیران ارشد** — فیلتر نمودن مخاطبین پیام‌رسان برای سهامداران صرفاً به مدیرعامل، قائم‌مقام و مدیران ارشد سازمان.
- **درج نام صادرکننده در کارت و ریز اقلام صورت‌حساب** — افزودن فیلد صادرکننده (`requester_name`) در سریالایزر و مودال جزئیات صورت‌حساب (`InvoiceDetailModal`).
- **اصلاح خودکار واژه «بلیط» به «بلیت» در سراسر سیستم** — استانداردسازی خودکار نگارش در سریالایزرها (`normalize_bilit`) و متون رابط کاربری.
- **حذف کد شرکت از ستون شرکت‌ها در جدول صورت‌حساب‌ها** — نمایش نام شرکت بدون کد اضافی در جدول (`BillingInvoicesPage`) با حفظ کد در کارت جزئیات.
- **رفع مشکل پرینت کارت ریز عملکرد و فاکتور** — پیاده‌سازی یوتیلیتی اختصاصی `printCardElement` جهت چاپ استاندارد و ایزوله کارت عملکرد مشتری و فاکتور در صفحه پرینت مجزا.

### 📊 BI Dashboards, Customer Summary Dataset & Shareholder Role
- **Customer Purchase & Payment Summary Dataset (`billing_customer_financial_summary`)** — Added live PostgreSQL view (`billing.0016`) and BI Dataset matching `billing_payer` with `billing_invoice` + `billing_manualdebt` (`total_purchase`), `billing_payment` + `billing_credit` (`total_payment`), and `balance`.
- **BI Pie/Donut & RTL Legend Fix** — Fixed `ChartWidget` initial mount during loading (`CARD_TYPES` guard), switched ECharts to `canvas` renderer with `dir="ltr"` and `\u2067...\u2069` Bidi isolation so outer labels, leader lines, `٪` signs, and legend swatches render cleanly without overlap; aligned `BillingDashboardPage` pie charts with Top-7 + `سایر` aggregation.
- **BI Table Customization, Pivot Styling & Manager-Locked Statement View** — Added user-defined table column headers (`columnLabels` in `WidgetConfigPanel`), unified regular table styling with Pivot Table (search bar, sticky blurred header, striped rows, `toLocaleString()` Persian digits), removed Presentation & PDF toolbar buttons from `DashboardBuilderPage`, and added manager-locked click-to-open `PayerStatementModal` directly on BI customer cells.
- **KPI Count-Up Pacing** — Tuned `AnimatedNumber` duration to `3300ms` with quartic ease-out for smooth, unhurried numeric reveals.
- **Shareholder Role (`shareholder` / سهامدار)** — Added `shareholder` role (`accounts.0011`) restricted strictly to BI Dashboards (`accessible_modules`, ERP switcher hidden, `/erp` redirects to `/dashboards`).

### 🎨 Unified App Shell, Liquid Glass Navigation & Billing Statement UX
- **Persistent Top Header (`AppShellLayout`)** — Unified the top header across Launcher, ERP, BI Dashboards, and Orbit Messenger to match the BI Dashboard design (`h-10` logo, consistent white/dark-navy surface, `z-50` fixed visibility during loading, and fixed brand-block width + `scrollbar-gutter: stable` so the module switcher never shifts position).
- **Liquid Glass Module Switcher (`ModuleSwitcherNav`)** — Added an Apple Liquid Glass sliding indicator (`cubic-bezier(0.32, 0.72, 0, 1)`) and lower-content-only loading/entrance transitions (`animate-module-enter`) so switching modules never reloads the header.
- **Unified ERP Surface** — Aligned `ERPLayout` and its sidebar (`top-[73px]`) with the clean `bg-white dark:bg-nx-navy` palette and unified header padding across all standalone tool pages.
- **Performance Statement Date Sorting (`PayerStatementModal`)** — Defaulted the ledger table to newest transactions first (`desc`) and made the `تاریخ` column header clickable to toggle chronological direction while preserving accurate running balances.

### 🏢 Office Automation: Tags, Circulars, Operational Docs & Reminders
- **Letter Tagging & Tag Search (`OfficeTag`)** — Added `OfficeTag` model and `tags` M2M on `Correspondence`; added a **Tag Search** combobox next to the **Archive (`بایگانی`)** tab on Letters and in the Circulars filter bar with Persian/Arabic normalization, partial tag matching, and automatic `meta.tags` refresh on creation.
- **Unit-Scoped Tags & Circulars Access** — Restricted `OfficeTag` and `circular` visibility to the creator's unit/team (`same_unit_q`), while **CEO, Finance Manager, Deputy (`قائم مقام`), and Admins** retain full cross-unit access to all tags and circulars.
- **Circulars (`بخش‌نامه‌ها`)** — Added `circular` correspondence type with default numbering letter **`ب`** (configurable per secretariat in Settings → Secretariats), definable circular category tags (airlines, hotels, heritage, etc.), and sorting by latest registration date.
- **Operational Docs (`اسناد عملیاتی`)** — Added internal-only `operational_doc` type gated by dedicated user permissions (`can_view_operational_docs`, `can_manage_operational_docs`) and `OperationalDocsRoute`.
- **Office Reminders (`یادآورها`)** — Added `OfficeReminder` model and `/erp/office/reminders` page with Jalali date/time scheduling and unified entity attachment via `EntityAttachmentModal`.
- **Invoice Payment Reminders** — Added optional `payment_reminder_at` on `ApprovalRequest` and `Invoice` (`BillingIssuePage.tsx`); automatically notifies finance managers, finance staff, and the invoice requester when due and unpaid.

### 💬 Messaging (Orbit) & Mini Chat Enhancements
- **Brand Contrast & Dark Mode Cards** — Fixed `index.css` light-mode `.text-white` overrides on corporate-colored bubbles/buttons and styled dark-mode received bubbles/cards as neutral gray (`zinc-800`) with crisp white text.
- **Mini Chat File Attachments & Preview** — Added `msg.attachments` rendering, file upload (`Paperclip`), and in-app `DocumentPreviewModal` preview directly inside `FloatingChatWidget.tsx`.
- **CRM Entity Attachments** — Extended `EntitySearchView` and `EntityAttachmentModal` to attach CRM `lead`, `opportunity`, and `activity` records in chat and reminders.

### 📊 BI Dashboards, Search, Dates & Notifications
- **BI Lazy-Loading & Card Animations** — Added `WidgetLoadingSkeleton` shimmers, `AnimatedNumber` cubic ease-out count-ups, and `AnimatedTypedText` reveals in `ChartWidget.tsx`.
- **100% Jalali Dates & Bilingual Digit Search** — Converted remaining Gregorian dates in `EntitySearchView`, `ChartWidget`, and `OpportunityRecordPanel` to Jalali; normalized Persian/Arabic/Latin digits in Office, GlobalSearch, and Messaging search endpoints.
- **Background Tab Notification Chime** — Installed persistent `AudioContext` unlock in `sound.ts`, periodic unread reminder chimes, and tab title unread badge `(N)` in `NotificationBell.tsx`.
- **Superuser Serialization** — Exposed `is_superuser` in `UserSerializer` so all admin route guards and launcher checks stay consistent.

## [Unreleased] — November 21, 2026

### 🏢 Office Automation
- **Workbench dashboard** — `/erp/office` is now a dashboard of stat cards (incoming, outgoing, internal, action-required, unread, CC, drafts, overdue) plus the latest letters; the full cartable with buckets and search moved to `/erp/office/correspondence`.
- **Attachments while composing** — a new letter can carry files: they are queued in the composer and uploaded to the letter's private endpoint right after the draft is created.
- **In-page previews** — PDF, JPG and PNG attachments open in a modal inside the letter page (blob from the authenticated download endpoint); Word/Excel/ZIP offer download and explain that preview is not available.
- **Secretariats live in Settings** — creating a secretariat and managing its registrars moved from the workbench modal to a dedicated «دبیرخانه‌ها» tab under Settings, where members are picked from the company's central user directory (name, division, role).
- **Multi-recipient composer** — a new letter can carry several recipients at once, each as primary recipient, action-required or CC; duplicate users are dropped and the letter's recipients stay editable on the draft page.
- **Jalali date pickers** — letter date and due date use the same shared Persian calendar picker as billing debts/payments, so every Office date is entered and shown in the Shamsi calendar.
- **Readable dropdowns** — native select options keep dark text on the light OS menu surface, fixing unselected items that were white-on-white in dark mode.
- **Launcher route fix** — the Office tile on the welcome screen now opens `/erp/office` instead of showing a "not enabled" toast.

### 📱 Mobile navigation (PWA)
- **New bottom bar** — left→right: dashboard, invoices, a large round quick-add button in the brand accent colour, the office workbench, and the menu sheet.
- **Quick add sheet** — the round button raises a sheet with new invoice, new payment, new CRM customer and new letter; each action lands on its page with the create form already open.

## [Unreleased] — November 20, 2026

### 🏢 Office Automation (Phase 1–2)
- **New `office` module** — `apps/office` owns correspondence, secretariats, recipients, routing, comments and business-record links. No foreign key crosses into finance/CRM; records are linked by `(entity_type, source_record_id)`.
- **Atomic letter registration** — per secretariat/type/year `SecretariatNumberSequence` locked with `select_for_update`; registered numbers are immutable and archiving never releases them (`1405/OUT/000001`).
- **Personal workbench** — inbox, action-required, sent, cc, overdue, drafts and archived buckets with counts, backed by real access filtering (company, participants, confidentiality).
- **Business context panel** — live read-only resolution of customer, invoice, receipt, payment and CRM opportunity; amounts are stripped server-side for non-financial roles; unavailable records show a controlled state.
- **Notifications** — registration, referral and reply create in-app notifications; new Office nav section and routes in the ERP layout and launcher.
- **Secretariat authority** — `SecretariatMember.can_register` gates registration (CEO/admin bypass); members are managed from the workbench «دبیرخانه‌ها» panel and Django admin.
- **Type-aware numbering** — official numbers now include the type book (`1405/CEN/O/000001`, `1405/CEN/I/000001`), so incoming and outgoing registers cannot collide; registration year is always Jalali, even when only a Gregorian `letter_date` is supplied.
- **E2E suite** — `apps/office/tests_e2e.py` drives the full secretariat journey through the API across three roles, plus a 4-thread parallel-registration test that proves numbers are never reused.
- **Timeline and archive hardening** — a referral is no longer duplicated in the timeline (route + action), and only the owner, creator or a manager may archive a letter.
- **Draft editing** — the letter page now edits subject, body, priority, due date and recipients while the letter is still a draft; the PATCH endpoint validates choices and dates, replaces recipients atomically, and refuses registered or archived letters and non-owners.
- **Private attachments** — letters accept PDF/JPG/PNG/DOCX/XLSX/ZIP up to 10 MB (10 files per letter), stored outside `MEDIA_ROOT` under `private_media/office` with random names and SHA-256 checksums; downloads stream through a permission-checked endpoint with `attachment`, `nosniff` and `no-store` headers.
- **Access-control fix** — a user without a team/division no longer matches letters whose recipients have a NULL team/division; secretariat members can now see letters assigned to their secretariat.
- **Browser E2E** — Playwright (`npm run test:e2e`) starts Django/Vite, seeds an isolated company and drives the non-manager secretary path: create, register, refer, reply; it also proves a non-member sees no register button and receives 403 from the API.
- **Tests** — 45 `apps.office` tests (numbering, tenant isolation, confidentiality, routing, API, financial gating, E2E, concurrency, attachments, draft editing); `tsc -b` clean.

## [Unreleased] — November 16, 2026

### 🚀 Build & Performance
- **Route-level code splitting** — `App.tsx` now lazy-loads every page with `React.lazy` + `Suspense`. The main bundle dropped from **4.69 MB (1.37 MB gzip)** to **~127 kB (40 kB gzip)**; each page is a small on-demand chunk.
- **Vendor chunking** — `vite.config.ts` splits React, Ant Design, ECharts, and AG Grid into cacheable vendor chunks.
- **Docker builds** — Added `backend/.dockerignore` and `frontend/.dockerignore` so local `.venv`, `node_modules`, build output, and secrets never enter the Docker build context.

### 🐛 Fixes
- **Audit log migrations** — `apps/audit_log` had models but no migrations, which made a fresh database (CI, Docker, `manage.py test`) fail with `relation "accounts_user" does not exist`. Added `audit_log/0001_initial`.
- **ESLint 9** — `npm run lint` failed because no flat config existed. Added `eslint.config.js`; fixed all 13 lint errors (empty catch blocks, unused expressions).
- **Test suite green** — Full backend suite now passes (**553 tests, 0 failures**). Fixed stale fixtures (`sales`, `service_sales`), `TenantPlan`/`TenantFeature` company FK fixtures, `rate_limiting` key prefix length (migration `0002`), LLM patch targets in `ai_insights`, and re-exported audit model registry helpers from `middleware`.
- **Sales/service-sales totals** — Invoice, order, quotation, and booking creation now aggregate `subtotal`, `discount_amount`, and `tax_amount` separately instead of folding tax into subtotal. Added the missing `PostingEngine.create_voucher` used by sales, trading, and service-sales posting engines.

## [Unreleased] — June 25, 2026

### 🎨 Chart Styling & Formatting
- **Chart background color** — Add custom background color via color picker in widget config
- **Chart background image** — Set a background image URL for any chart widget
- **Color picker** — Native HTML5 color picker for precise background color selection
- **KPI full numbers** — KPI cards now show complete numbers (e.g., `1,234,567,890`) instead of abbreviated M/B/K
- **COUNT DISTINCT** — New aggregation option for counting unique values in a column

### 📊 New Chart Types & Sorting
- **Horizontal bar chart** — New `bar_horizontal` chart type for horizontal bar visualizations
- **Sort by max/min** — Charts can now be sorted ascending or descending by value
- **Limit bar count** — Limit the number of bars/categories displayed (e.g., top 10)

### 🏢 Organization & Assignment
- **Company-level bulk assign** — Assign dashboards to all employees in a company
- **Division-level bulk assign** — Existing division-level bulk assignment
- **Team-level bulk assign** — Existing team-level bulk assignment
- **Auto-assignment** — When users join a division/team, existing dashboard assignments are replicated

### 📝 Dashboard Management
- **Dashboard rename & description edit** — Edit dashboard name and description via modal in the dashboard list
- **Dashboard context menu** — Three-dot menu on each dashboard card with edit, duplicate, share, delete options

### 🎯 Page Navigation
- **3-dot menu on all page tabs** — Context menu (rename, duplicate, delete, export, access control) now accessible on ALL page tabs via hover, not just the active tab
- **MoreVertical icon** — Replaced confusing GripVertical with proper 3-dot (⋮) menu icon

### 🔔 Notifications System
- **Notification bell** — Real-time bell icon with unread count badge in navigation header
- **Assignment notifications** — Auto-notify users when dashboards are assigned/updated
- **Mark as read** — Mark individual or all notifications as read
- **30-second polling** — Automatic notification refresh

### 🗺️ Org Chart
- **OrgChartPage** — Visual tree layout showing companies → divisions → teams → members
- **Expand/collapse** — Collapsible org chart nodes
- **Member cards** — Role badges and department info for each member

### 🌙 Dark Theme
- **System-wide dark mode** — Toggle between light and dark themes via header button
- **Persisted preference** — Theme choice saved in localStorage via Zustand
- **TailwindCSS dark classes** — Dark mode applied to LoginPage and DataUploadPage

### 📋 Filter Access Control
- **Per-filter role restriction** — Each filter control can be restricted to specific roles
- **Role picker in filter bar** — Inline role picker for filter access control
- **Server-side enforcement** — Filter restrictions enforced in the dataset query backend

### 📄 Documentation
- **Comprehensive docs** — `DOCUMENTATION.md` covering architecture, API, RBAC, dark theme, deployment
- **README update** — Updated with new features, license info, and screenshots section
- **CHANGELOG** — This file tracking all changes

### 🔐 License
- **Apache 2.0 → Nexivo Pro License** — Changed from Apache to proprietary Pro license
- **Commercial use restriction** — Commercial use requires separate license

### 🐛 Bug Fixes
- **Bulk assign notifications** — Only notify newly assigned users, not skipped ones
- **N+1 notification creation** — Fixed using `bulk_create` for bulk assignments
- **Graph chart colors** — Fixed color resolution order in graph/network chart
