# گزارش Discovery — Kerman Khodro Travel (AutoGuide)

تاریخ بررسی: 2026-12-26 | برنچ کاری: `autoguide` | Commit مبنا: `37a40ab`

## 1. ساختار Repository

| بخش | یافته |
|---|---|
| Backend | Django 4.2.30 در `backend/` با 27 اپلیکیشن زیر `backend/apps/` |
| Frontend | React 18.3 + TypeScript 5.5 + Vite 5.4 در `frontend/` |
| دیتابیس محلی | PostgreSQL 15 در کانتینر `nexivo_db` روی `127.0.0.1:5544`، دیتابیس `kermankhodro` |
| Cache | Redis در کانتینر `nexivo_redis` روی `127.0.0.1:6379` |
| Playwright موجود | `@playwright/test` 1.65.1 در Frontend؛ `frontend/playwright.config.ts` |
| اجرای محلی | `dev.bat` (ویندوز) و `Makefile` |
| فونت | `@fontsource/vazirmatn` در Frontend (woff/woff2)؛ TTF رسمی OFL در `autoguide/assets/fonts` |
| مجوز پروژه | «Nexivo Pro License» (اختصاصی، All rights reserved) |

## 2. Frontend

- `frontend/src/App.tsx`: 142 تعریف Route شناسایی شد. مسیرهای اصلی: `/login`، `/` و `/launcher` (لانچر)، `/erp/...` (ماژول‌های ERP)، `/dashboards`، `/orbit`، `/db-manager`، `/data/upload`.
- Guardها: `PrivateRoute`، `OfficeRoute`، `OperationalDocsRoute`، `BIRoute`، `OrbitRoute`، `CRMRoute`، `FinanceRoute`، `FinanceIssueRoute`، `ManagementRoute`، `SystemAdminRoute`.
- لانچر (`frontend/src/pages/LauncherPage.tsx`):
  - `MODULE_DEFINITIONS` شامل 9 ماژول: `finance`، `bi_dashboard`، `orbit`، `messaging`، `office`، `crm`، `settings`، `db_manager`، `datasets`.
  - `DELIVERED_MODULES` = `bi_dashboard`, `finance`, `crm`, `office`, `orbit`, `messaging`.
  - فیلتر نقش: `isSysAdmin` (role=`admin` یا superuser) → کارت‌های `settings` و `db_manager`؛ `canViewFinance`؛ `canAccessCrm`؛ `shareholder/chairman` میان‌بر contracts را نمی‌بینند.
- صفحه ورود (`frontend/src/pages/LoginPage.tsx`): فرم با `#username`، `#password` و دکمه «ورود»؛ ارسال به `/api/v1/auth/login/` و ذخیره توکن در `localStorage['nexivo-auth']`.

## 3. Backend

- 27 اپلیکیشن Django؛ اپلیکیشن‌های مرتبط با ماژول‌های لانچر: `accounts`، `billing` (finance)، `dashboards` (bi_dashboard)، `crm`، `office`، `messaging` (orbit)، `db_manager`، `datasets`.
- مدل کاربر (`backend/apps/accounts/models.py`): `ROLE_CHOICES` شامل 7 نقش: `finance`, `sales`, `deputy`, `ceo`, `admin`, `shareholder`, `chairman`. مدل `CustomRole` نیز برای نقش‌های سفارشی وجود دارد.
- `MODULE_CHOICES` شامل 20 ماژول است؛ `ALL_MODULE_IDS` از همان ساخته می‌شود.
- دسترسی ماژول‌ها: `UserSerializer.get_accessible_modules` در `backend/apps/accounts/serializers.py` (مبتنی بر `company.enabled_modules`، نقش و فلگ‌های مجوز).
- APIهای مرتبط با ورود و لانچر: `auth/login/`، `auth/profile/`، `auth/user-modules/`، `auth/launcher-order/`، `auth/online-users/`.
- کلاس‌های Permission: `IsOwnerOrAdmin`، `IsCEO`، `IsFinanceOrAbove`، `IsSalesOrAbove`، `RequireModule` و Permissionهای ماژول‌های دیگر.

## 4. داده و Fixture موجود

- دیتابیس توسعه در ابتدای کار 9 کاربر و 1 شرکت («سفرهای کرمان خودرو») با هر 7 نقش و 1 نقش سفارشی داشت.
- دو migration اعمال‌نشده وجود داشت (`accounts.0020_company_launcher_settings` و `billing.0018_companysettings_plain_word_templates`) که اجرای برنامه را با خطای «ستون وجود ندارد» متوقف می‌کرد. قبل از اعمال، بکاپ `backups/autoguide_pre_migrate.sql` گرفته شد و سپس migrationها اعمال شدند.
- دستورات Seed موجود: `seed_kkt`، `seed_office_e2e`، `create_dev_data`، `bootstrap_admin`، `seed_default_modules`، `seed_trading_data`، `seed_default_accounts`.
- `seed_office_e2e` الگوی Fixture ایزوله (شرکت و کاربران اختصاصی، بدون دست‌زدن به سایر داده‌ها) است.

## 5. تست‌های موجود

- تنها تست Playwright موجود: `frontend/e2e/secretariat-flow.spec.ts`.
- `frontend/playwright.config.ts`: Frontend روی پورت 3100، Backend روی 8010، `workers: 1`، `channel: msedge` در ویندوز، `webServer` با `seed_office_e2e` و `runserver 127.0.0.1:8010 --noreload`، Trace و Screenshot در شکست.

## 6. محیط و ابزارها

- Python 3.11.15 در `.venv`.
- نصب‌شده از قبل: Django، Pillow 10.4 (با libraqm)، PyYAML، Jinja2.
- نصب‌شده برای AutoGuide: `playwright==1.56.0`، `pydantic==2.11.7`، `mkdocs-material==9.6.20`، `piper-tts==1.9.2`، `pypdf==5.9.0`.
- مرورگر: Microsoft Edge 159 از طریق `channel=msedge` (همان الگوی `playwright.config.ts`).
- `ffmpeg` 6.1.1 و `ffprobe` روی PATH (با libass، overlay، adelay، amix).
- Docker 29.7.2 در دسترس؛ کانتینرهای `nexivo_db` و `nexivo_redis` در ابتدا متوقف بودند و روشن شدند.

## 7. نقشه اولیه ماژول‌ها و نقش‌ها

ماژول‌های کاتالوگ (از لانچر): `authentication`, `launcher`, `finance`, `bi_dashboard`, `crm`, `office`, `orbit`, `settings`, `db_manager`, `datasets`.

نقش‌ها (از مدل کاربر): `finance`, `sales`, `deputy`, `ceo`, `admin`, `shareholder`, `chairman`.

دسترسی واقعی هر نقش در Runtime بررسی و در `autoguide/workspace/catalog/ROLE_PERMISSION_MODEL.md` ثبت شد؛ نتایج کلیدی:

| نقش | کارت‌های قابل مشاهده در لانچر |
|---|---|
| finance | BI، مالی، اتوماسیون اداری، Orbit |
| sales | BI، مالی، CRM، اتوماسیون اداری، Orbit |
| deputy | BI، مالی، اتوماسیون اداری، Orbit |
| ceo | BI، مالی، CRM، اتوماسیون اداری، Orbit |
| admin | همه موارد بالا + تنظیمات + استودیو پایگاه داده |
| shareholder / chairman | BI، اتوماسیون اداری، Orbit |
