from django.contrib.auth.models import AbstractUser
from django.db import models
from .role_filters import RoleFilter  # noqa: F401 — registered via role_filters.py


# ─── Module Registry ──────────────────────────────────────────────
# Each module that Nexivo can host is declared here.  The key is the
# stable slug used in enabled_modules JSON and route guards.
MODULE_CHOICES = [
    ("bi_dashboard", "BI Dashboard"),
    ("finance",       "Finance"),
    ("crm",           "CRM"),
    ("office",        "Office Automation"),
    ("db_manager",    "Database Manager"),
    ("datasets",      "Data Upload"),
    ("llm",           "LLM Gateway"),
    ("settings",      "Settings"),
    ("manufacturing",  "Manufacturing"),
    ("inventory",      "Inventory"),
    ("workflow",       "Workflow Engine"),
    ("purchasing",     "Purchasing"),
    ("sales",          "Sales"),
    ("trading",        "Trading"),
    ("service_sales",  "Service Sales"),
    ("service_management", "Service Management"),
    ("hr",             "HR"),
    ("reporting",       "Reporting & Analytics"),
    ("ai_insights",     "AI Insights"),
    ("orbit",           "Messaging & Collaboration (Orbit)"),
    ("training",        "مرکز آموزش"),
]

ALL_MODULE_IDS = [m[0] for m in MODULE_CHOICES]


class Company(models.Model):
    """Top-level organization (e.g., a holding company or brand)."""
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    logo = models.ImageField(upload_to="companies/", blank=True, null=True)

    # ── System-wide branding (NEXIVO Design System tokens) ─────────
    # Defaults match color-palette.json; a CEO/Admin can override them
    # per company from Settings → Branding.
    primary_color = models.CharField(
        max_length=7, default="#3678F6",
        help_text="Intelligence Blue — primary action signal (#RRGGBB)",
    )
    accent_color = models.CharField(
        max_length=7, default="#24C6B2",
        help_text="Digital Teal — status/success signal (#RRGGBB)",
    )

    # Which Nexivo modules this company has subscribed to / enabled.
    # Stored as a JSON list of module slugs, e.g. ["bi_dashboard", "datasets"].
    # A superuser bypasses this; a normal user only sees modules that are:
    #   1. present in their company's enabled_modules, AND
    #   2. permitted by their role (see permissions.py).
    enabled_modules = models.JSONField(
        default=list,
        blank=True,
        help_text='List of enabled module slugs, e.g. ["bi_dashboard", "datasets"]',
    )

    # Order of the launcher cards, chosen by the system administrator.
    # A JSON list of module slugs; a slug missing from it keeps its default
    # place after the listed ones.
    launcher_order = models.JSONField(
        default=list,
        blank=True,
        help_text='Launcher card order, e.g. ["finance", "office"]',
    )

    # Launcher appearance and permissions, edited from Settings → Launcher.
    launcher_hero = models.ImageField(
        upload_to="launcher/", blank=True, null=True, verbose_name="تصویر هیرو لانچر"
    )
    login_background = models.ImageField(
        upload_to="branding/", blank=True, null=True, verbose_name="تصویر پس‌زمینه ورود"
    )
    launcher_user_reorder = models.BooleanField(
        default=False,
        verbose_name="اجازه جابجایی ترتیب کارت‌های لانچر به کاربران",
    )

    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    def has_module(self, module_id: str) -> bool:
        """Return True if *module_id* is in this company's enabled list."""
        return module_id in (self.enabled_modules or [])

    def enable_module(self, module_id: str) -> None:
        """Add a module to the enabled list (idempotent)."""
        current = self.enabled_modules or []
        if module_id not in current:
            current.append(module_id)
            self.enabled_modules = current
            self.save(update_fields=["enabled_modules"])

    def disable_module(self, module_id: str) -> None:
        """Remove a module from the enabled list (idempotent)."""
        current = self.enabled_modules or []
        if module_id in current:
            current.remove(module_id)
            self.enabled_modules = current
            self.save(update_fields=["enabled_modules"])


class Division(models.Model):
    """A division within a company (e.g., Sales Division, Finance Division)."""
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="divisions")
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    # The manager of this division
    manager = models.ForeignKey(
        "User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="managed_divisions",
        help_text="Manager responsible for this division",
    )
    # Parent division for nested hierarchy (optional)
    parent = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="subdivisions",
        help_text="Parent division (for sub-divisions)",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["company__name", "name"]
        verbose_name_plural = "divisions"

    def __str__(self):
        return f"{self.company.name} → {self.name}"


class CustomRole(models.Model):
    """Custom role created by admins for fine-grained access control."""
    value = models.CharField(max_length=50, unique=True, help_text="Unique identifier (e.g. 'marketing')")
    label = models.CharField(max_length=100, help_text="Display name (e.g. 'بازاریابی')")
    color = models.CharField(max_length=50, default='bg-gray-100 text-gray-700', help_text="Tailwind color classes")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['label']

    def __str__(self):
        return f"{self.label} ({self.value})"


class Team(models.Model):
    """A team within a division (e.g., Sales Team North, Finance Team Auditing)."""
    division = models.ForeignKey(Division, on_delete=models.CASCADE, related_name="teams")
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    # The team lead / manager
    manager = models.ForeignKey(
        "User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="managed_teams",
        help_text="Team lead responsible for this team",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["division__company__name", "division__name", "name"]

    def __str__(self):
        return f"{self.division.company.name} → {self.division.name} → {self.name}"


class User(AbstractUser):
    """
    Custom user model with role-based access for Nexivo.
    Roles: finance, sales, ceo, admin
    """

    ROLE_CHOICES = [
        ("finance", "Finance"),
        ("sales", "Sales"),
        ("deputy", "Deputy"),
        ("ceo", "CEO"),
        ("admin", "Admin"),
        ("shareholder", "Shareholder"),
        ("chairman", "Chairman"),
    ]

    role = models.CharField(max_length=50, choices=ROLE_CHOICES, default="sales")
    department = models.CharField(max_length=100, blank=True, default="")
    # Contact details the user keeps on their own settings page.
    phone = models.CharField(max_length=20, blank=True, default="", verbose_name="موبایل")
    avatar = models.ImageField(upload_to="avatars/", blank=True, null=True)
    signature = models.ImageField(
        upload_to="signatures/", blank=True, null=True, verbose_name="اسکن امضا"
    )

    # Org hierarchy links
    company = models.ForeignKey(
        Company,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="employees",
        help_text="Company this user belongs to",
    )
    division = models.ForeignKey(
        Division,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="employees",
        help_text="Division this user belongs to",
    )
    team = models.ForeignKey(
        Team,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="members",
        help_text="Team this user belongs to",
    )
    # Direct manager (for org chart / reporting lines)
    reports_to = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="direct_reports",
        help_text="Direct manager this user reports to",
    )

    # ── Billing permissions (KKTCOIG spec §3.1 / §9) ──────────────────
    # Granular flags enforced per route; the frontend uses the same flags to
    # show or hide actions. They complement `role`, which still drives the
    # module launcher.
    can_view = models.BooleanField(default=True, verbose_name="مشاهده")
    can_pay = models.BooleanField(default=False, verbose_name="ثبت پرداخت")
    can_issue = models.BooleanField(default=False, verbose_name="صدور صورتحساب")
    can_manage_users = models.BooleanField(default=False, verbose_name="مدیریت کاربران")
    can_manage_settings = models.BooleanField(default=False, verbose_name="مدیریت تنظیمات")
    can_delete_history = models.BooleanField(default=False, verbose_name="حذف تاریخچه")
    can_delete_payment = models.BooleanField(default=False, verbose_name="حذف پرداخت")
    can_export = models.BooleanField(default=False, verbose_name="خروجی گرفتن")
    can_manage_companies = models.BooleanField(default=False, verbose_name="مدیریت شرکت‌ها")
    can_view_management = models.BooleanField(default=False, verbose_name="مشاهده داشبورد مدیریتی")
    can_submit = models.BooleanField(default=True, verbose_name="ارسال درخواست")
    can_approve = models.BooleanField(default=False, verbose_name="تأیید درخواست")
    can_edit_template = models.BooleanField(default=False, verbose_name="ویرایش قالب")
    can_manage_circulars = models.BooleanField(default=False, verbose_name="مدیریت بخش‌نامه‌ها")
    can_view_operational_docs = models.BooleanField(default=False, verbose_name="مشاهده اسناد عملیاتی")
    can_manage_operational_docs = models.BooleanField(default=False, verbose_name="مدیریت اسناد عملیاتی")
    is_office_manager = models.BooleanField(
        default=False,
        verbose_name="مدیر اداری",
        help_text="ثبت و تأیید نهایی مرخصی و ماموریت در اتوماسیون اداری",
    )

    # CRM operational permissions (same pattern as the billing matrix).
    # Viewing is on by default; writes stay closed until a manager grants them.
    can_crm_view = models.BooleanField(default=True, verbose_name="مشاهدهٔ CRM")
    can_crm_edit = models.BooleanField(default=False, verbose_name="ویرایش CRM")
    can_crm_delete = models.BooleanField(default=False, verbose_name="حذف CRM")
    can_crm_close = models.BooleanField(default=False, verbose_name="بستن معامله")
    can_crm_convert = models.BooleanField(default=False, verbose_name="تبدیل سرنخ")

    last_seen_at = models.DateTimeField(null=True, blank=True, verbose_name="آخرین بازدید")

    # Two-factor sign-in with Google Authenticator (TOTP).
    totp_secret = models.CharField(max_length=64, blank=True, default="")
    # New device secret waiting for a valid code; the old secret stays active
    # until the new app confirms it.
    totp_pending_secret = models.CharField(max_length=64, blank=True, default="")
    # Time step (30s counter) of the last accepted TOTP code; a code at or
    # below it is a replay and is refused.
    totp_last_used_step = models.BigIntegerField(default=0)
    totp_enabled = models.BooleanField(default=False, verbose_name="ورود دو مرحله‌ای فعال")
    # Bumped on password change and on deactivation. Tokens carry the value
    # they were made with; a mismatch invalidates access and refresh tokens.
    token_version = models.PositiveIntegerField(default=0)
    totp_confirmed_at = models.DateTimeField(null=True, blank=True, verbose_name="زمان فعال‌سازی ورود دو مرحله‌ای")

    class Meta:
        verbose_name = "user"
        verbose_name_plural = "users"

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"

    @property
    def is_ceo(self):
        return self.role == "ceo"

    @property
    def is_finance(self):
        return self.role == "finance"

    @property
    def is_sales(self):
        return self.role == "sales"

    @property
    def is_admin_user(self):
        return self.role == "admin" or self.is_staff


class CompanyFont(models.Model):
    """Uploaded font family used to render DOCX/XLSX previews.

    The family name must match the name used inside the document (for example
    "B Nazanin"), because the preview injects it as an @font-face rule.
    """

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="fonts")
    name = models.CharField(max_length=120)
    file = models.FileField(upload_to="fonts/")
    uploaded_by = models.ForeignKey(
        "User", on_delete=models.SET_NULL, null=True, blank=True, related_name="uploaded_fonts",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "فونت سازمان"
        verbose_name_plural = "فونت‌های سازمان"

    def __str__(self):
        return f"{self.name} ({self.company_id})"
