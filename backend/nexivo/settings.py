"""
Django settings for Nexivo project.
"""

import os
from pathlib import Path
from decouple import config

BASE_DIR = Path(__file__).resolve().parent.parent

# Security
SECRET_KEY = config("SECRET_KEY", default="django-insecure-change-me-in-production")
DEBUG = config("DEBUG", default="0", cast=bool)
# A production host sets this to its real host names; the "*" default keeps
# local runs and the compose healthcheck working.
ALLOWED_HOSTS = [host.strip() for host in config("ALLOWED_HOSTS", default="*").split(",") if host.strip()]

# The container healthcheck calls /health/ on 127.0.0.1, which has no domain in
# its Host header. These loopback names are always accepted, so setting a real
# ALLOWED_HOSTS cannot turn the probe into a 400 and block the frontend. They
# only resolve inside the host or the compose network, so nothing is opened up.
ALLOWED_HOSTS = sorted(set(ALLOWED_HOSTS) | {"127.0.0.1", "localhost", "[::1]", "backend"})

# Cookies are marked Secure only when the site is served over TLS, because a
# Secure cookie is dropped on plain HTTP and login would silently fail.
COOKIE_SECURE = config("COOKIE_SECURE", default=0, cast=bool)
SESSION_COOKIE_SECURE = COOKIE_SECURE
CSRF_COOKIE_SECURE = COOKIE_SECURE
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "SAMEORIGIN"

# nginx terminates TLS and forwards the original scheme in this header.
if config("TRUST_PROXY", default=1, cast=bool):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Application definition
INSTALLED_APPS = [
    "daphne",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third-party
    "rest_framework",
    "corsheaders",
    "drf_spectacular",
    "channels",
    # Local apps
    "apps.core.apps.CoreConfig",
    "apps.accounts.apps.AccountsConfig",
    "apps.billing.apps.BillingConfig",
    "apps.datasets.apps.DatasetsConfig",
    "apps.dashboards.apps.DashboardsConfig",
    "apps.db_manager.apps.DbManagerConfig",
    "apps.finance.apps.FinanceConfig",
    "apps.llm.apps.LlmConfig",
    "apps.manufacturing.apps.ManufacturingConfig",
    "apps.workflow.apps.WorkflowConfig",
    "apps.inventory.apps.InventoryConfig",
    "apps.purchasing.apps.PurchasingConfig",
    "apps.sales.apps.SalesConfig",
    "apps.trading.apps.TradingConfig",
    "apps.service_sales.apps.ServiceSalesConfig",
    "apps.service_management.apps.ServiceManagementConfig",
    "apps.crm.apps.CRMConfig",
    "apps.office.apps.OfficeConfig",
    "apps.hr.apps.HRConfig",
    "apps.reporting.apps.ReportingConfig",
    "apps.ai_insights.apps.AiInsightsConfig",
    "apps.rate_limiting.apps.RateLimitingConfig",
    "apps.multi_tenant.apps.MultiTenantConfig",
    "apps.sso.apps.SSOConfig",
    "apps.audit_log.apps.AuditLogConfig",
    "apps.messaging.apps.MessagingConfig",
    "apps.updater.apps.UpdaterConfig",
    "apps.training.apps.TrainingConfig",
]

# Rate Limiting
RATE_LIMIT_DEFAULT_REQUESTS_PER_MINUTE = 60

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "apps.accounts.middleware.RoleMiddleware",
    "apps.rate_limiting.throttling.RateLimitLoggingMiddleware",
    "apps.audit_log.middleware.AuditLogMiddleware",
]

ROOT_URLCONF = "nexivo.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "nexivo.wsgi.application"
ASGI_APPLICATION = "nexivo.asgi.application"

# Database
# Detect if running inside Docker (DB_HOST defaults to 'postgres' in docker-compose)
def _resolve_db_host():
    host = config("DB_HOST", default="localhost")
    if host == "postgres" and not os.path.exists("/.dockerenv"):
        return "localhost"
    return host

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": config("POSTGRES_DB", default="nexivo"),
        "USER": config("POSTGRES_USER", default="nexivo_user"),
        "PASSWORD": config("POSTGRES_PASSWORD", default="nexivo_pass"),
        "HOST": _resolve_db_host(),
        "PORT": config("DB_PORT", default="5432"),
        # For ASGI without PgBouncer, CONN_MAX_AGE should be 0 to avoid leaking persistent thread connections
        "CONN_MAX_AGE": config("CONN_MAX_AGE", default=0, cast=int),
    }
}

# Custom User Model
AUTH_USER_MODEL = "accounts.User"

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Internationalization
LANGUAGE_CODE = "fa-ir"
TIME_ZONE = "Asia/Tehran"
USE_I18N = True
USE_TZ = True

# Static files
STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "static"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
# Uploaded files are served only through signed URLs (/api/v1/files/). nginx
# serves the internal /media/ location via X-Accel-Redirect in production.
USE_X_ACCEL_REDIRECT = config("USE_X_ACCEL_REDIRECT", default=0, cast=bool)

# Office attachments are private: stored outside MEDIA_ROOT and streamed only
# through an authenticated, permission-checked endpoint. Configurable via env
# so production can point it at a persistent volume (OFFICE_ATTACHMENT_ROOT).
OFFICE_ATTACHMENT_ROOT = Path(config(
    "OFFICE_ATTACHMENT_ROOT",
    default=str(BASE_DIR / "private_media" / "office"),
))

# Backups written by the update page. It is a volume in production so the files
# survive a rebuild of the web image.
BACKUP_ROOT = config("BACKUP_ROOT", default=str(BASE_DIR / "backups"))

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# REST Framework
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "apps.audit_log.authentication.AuditedJWTAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    # One reverse proxy (nginx) sits in front of Django in production.
    "NUM_PROXIES": config("NUM_PROXIES", default=1, cast=int),
    # Throttling
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "3000/hour",
        "user": "15000/hour",
        "llm_chat": "60/minute",
        "nl_query": "60/minute",
        "alert": "120/minute",
        # Shared office IP with 8-10 users signing in together. Per-account
        # lockout in login_view stops password guessing.
        "login": config("LOGIN_THROTTLE_RATE", default="120/minute"),
    },
}

# CORS. The production host passes its real origin through CORS_ALLOWED_ORIGINS.
CORS_ALLOWED_ORIGINS = [
    origin.strip()
    for origin in config(
        "CORS_ALLOWED_ORIGINS",
        default="http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
CORS_ALLOW_CREDENTIALS = True

# Needed when the site is behind a TLS proxy on a different origin.
CSRF_TRUSTED_ORIGINS = [
    origin.strip()
    for origin in config("CSRF_TRUSTED_ORIGINS", default="").split(",")
    if origin.strip()
]

# JWT Settings
JWT_SECRET = config("SECRET_KEY", default=SECRET_KEY)
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_HOURS = config("JWT_EXPIRATION_HOURS", default=6, cast=int)
JWT_REFRESH_DAYS = config("JWT_REFRESH_DAYS", default=14, cast=int)

# Superset Integration
SUPERSET_API_URL = config("SUPERSET_API_URL", default="http://superset:8088/api/v1")
SUPERSET_USERNAME = config("SUPERSET_USERNAME", default="admin")
SUPERSET_PASSWORD = config("SUPERSET_PASSWORD", default="admin")
SUPERSET_DEFAULT_DATABASE_ID = config("SUPERSET_DEFAULT_DATABASE_ID", default=1, cast=int)

# Redis / Celery
REDIS_URL = config("REDIS_URL", default="redis://redis:6379/0")
CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = REDIS_URL

# Outbound email (task-board reminders). Leave EMAIL_HOST empty to disable.
EMAIL_HOST = config("EMAIL_HOST", default="")
EMAIL_PORT = config("EMAIL_PORT", default=587, cast=int)
EMAIL_HOST_USER = config("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = config("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = config("EMAIL_USE_TLS", default=True, cast=bool)
DEFAULT_FROM_EMAIL = config("DEFAULT_FROM_EMAIL", default="no-reply@nexivo.local")

# Redis Cache configuration
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": REDIS_URL,
        "TIMEOUT": 300,
        "KEY_PREFIX": "nexivo",
    }
}

# Periodic maintenance; run `celery -A nexivo beat` alongside the worker.
CELERY_BEAT_SCHEDULE = {
    # Releases generated-file payloads past the retention window every hour.
    "purge-expired-billing-files": {
        "task": "billing.purge_expired_files",
        "schedule": 3600.0,
    },
    # یادآوری سررسید کارت‌های برد وظایف (اعلان داخلی، ایمیل، پیام‌رسان)
    "remind-board-cards": {
        "task": "office.remind_board_cards",
        "schedule": 3600.0,
    },
    # یادآوری رویدادهای تقویم ۲۴ ساعت و ۱ ساعت قبل
    "remind-calendar-events": {
        "task": "office.remind_calendar_events",
        "schedule": 1800.0,
    },
}

# Django Channels (WebSocket support for real-time alerts)
try:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels_redis.core.RedisChannelLayer",
            "CONFIG": {
                "hosts": [REDIS_URL],
            },
        },
    }
except Exception:
    CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        },
    }

# DRF Spectacular (OpenAPI)
SPECTACULAR_SETTINGS = {
    "TITLE": "Nexivo ERP API",
    "DESCRIPTION": "Nexivo ERP — OpenAPI documentation for all modules:\n\n- **Finance** — Invoices, receipts, payments, cheques, chart of accounts\n- **Inventory** — Warehouses, stock movements, reservations\n- **Purchasing** — Purchase orders, requests, goods receipts\n- **Sales** — Quotations, orders, invoices, returns\n- **Manufacturing** — BOMs, routings, work centers, production orders, QC\n- **Trading** — Import/export orders, containers, shipments\n- **Service Sales** — Bookings, tickets, tours, hotels, passengers\n- **Service Management** — Requests, work orders, technicians, contracts, SLA\n- **CRM** — Leads, opportunities, activities, campaigns\n- **HR** — Employees, attendance, departments, payroll, evaluations\n- **Reporting** — Report templates, dashboards, KPIs, scheduled reports\n- **AI Insights** — Anomaly detection, forecasting, NL queries\n- **SSO & Identity** — SAML/OIDC provider management, JIT provisioning\n- **Rate Limiting** — Per-module throttling\n- **Multi-Tenant** — Tenant provisioning and management",
    "VERSION": "0.17.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "TAGS": [
        {"name": "Auth", "description": "JWT authentication and user management"},
        {"name": "Finance", "description": "Invoices, receipts, payments, and accounting"},
        {"name": "Inventory", "description": "Warehouses, stock movements, reservations"},
        {"name": "Purchasing", "description": "Purchase orders and goods receipts"},
        {"name": "Sales", "description": "Quotations, orders, invoices, returns"},
        {"name": "Manufacturing", "description": "BOMs, routings, work centers, production orders"},
        {"name": "Trading", "description": "Import/export orders and shipments"},
        {"name": "Service Sales", "description": "Bookings, tickets, tours, hotels"},
        {"name": "Service Management", "description": "Requests, work orders, technicians, SLA"},
        {"name": "CRM", "description": "Leads, opportunities, activities, campaigns"},
        {"name": "HR", "description": "Employees, attendance, departments, payroll"},
        {"name": "Reporting", "description": "Report templates, dashboards, KPIs"},
        {"name": "AI Insights", "description": "Anomaly detection, forecasting, NL queries"},
        {"name": "SSO", "description": "SAML/OIDC identity providers and JIT provisioning"},
        {"name": "Rate Limiting", "description": "Per-module throttling configuration"},
        {"name": "Multi-Tenant", "description": "Tenant provisioning and management"},
    ],
}

# Rate Limiting
RATE_LIMIT_DEFAULT_REQUESTS_PER_MINUTE = 60
RATE_LIMIT_DEFAULT_REQUESTS_PER_HOUR = 1000
RATE_LIMIT_DEFAULT_REQUESTS_PER_DAY = 10000
RATE_LIMIT_LOG_RETENTION_DAYS = 90

# Role choices
ROLE_FINANCE = "finance"
ROLE_SALES = "sales"
ROLE_CEO = "ceo"
ROLE_ADMIN = "admin"
ROLE_UPDATER = "updater"
ROLE_CHOICES = [
    (ROLE_FINANCE, "Finance"),
    (ROLE_SALES, "Sales"),
    (ROLE_CEO, "CEO"),
    (ROLE_ADMIN, "Admin"),
    (ROLE_UPDATER, "Updater"),
]

# Nexivo Orbit Messaging Settings
NEXIVO_MESSAGING_ENABLED = config("NEXIVO_MESSAGING_ENABLED", default=True, cast=bool)
NEXIVO_MESSAGING_MAX_MESSAGE_LENGTH = config("NEXIVO_MESSAGING_MAX_MESSAGE_LENGTH", default=20000, cast=int)
NEXIVO_MESSAGING_MAX_ATTACHMENT_SIZE_MB = config("NEXIVO_MESSAGING_MAX_ATTACHMENT_SIZE_MB", default=25, cast=int)
NEXIVO_MESSAGING_PRESENCE_HEARTBEAT_SECONDS = config("NEXIVO_MESSAGING_PRESENCE_HEARTBEAT_SECONDS", default=30, cast=int)
NEXIVO_MESSAGING_PRESENCE_TTL_SECONDS = config("NEXIVO_MESSAGING_PRESENCE_TTL_SECONDS", default=90, cast=int)
NEXIVO_MESSAGING_TYPING_TTL_SECONDS = config("NEXIVO_MESSAGING_TYPING_TTL_SECONDS", default=8, cast=int)
NEXIVO_MESSAGING_DEFAULT_PAGE_SIZE = config("NEXIVO_MESSAGING_DEFAULT_PAGE_SIZE", default=50, cast=int)
NEXIVO_MESSAGING_MAX_PAGE_SIZE = config("NEXIVO_MESSAGING_MAX_PAGE_SIZE", default=100, cast=int)
NEXIVO_MESSAGING_EDIT_WINDOW_MINUTES = config("NEXIVO_MESSAGING_EDIT_WINDOW_MINUTES", default=15, cast=int)
NEXIVO_MESSAGING_READ_RECEIPTS_ENABLED = config("NEXIVO_MESSAGING_READ_RECEIPTS_ENABLED", default=True, cast=bool)
MESSAGING_ATTACHMENT_ROOT = BASE_DIR / "private_media" / "messaging"

