"""
Nexivo Office — correspondence, secretariat and business-record links.

Office owns its own records; customers, invoices, receipts and CRM records
stay in the business domain and are referenced by (entity_type, id) only.
No foreign key crosses into finance or CRM, so the Office domain can later
move to its own database without a schema rewrite.
"""

from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import BaseModel

from .storage import attachment_storage


class Secretariat(BaseModel):
    """A registration desk that owns a numbering sequence."""

    name = models.CharField(max_length=150)
    code = models.CharField(max_length=20, help_text="Short code used in registration numbers")
    is_active = models.BooleanField(default=True)
    # Numbering rules, editable by admins and the secretariat's own managers.
    number_pattern = models.CharField(
        max_length=120,
        default="{year}/{code}/{type}/{seq}",
        help_text="Placeholders: {year} {code} {type} {seq}",
    )
    sequence_padding = models.PositiveSmallIntegerField(default=6)
    persian_digits = models.BooleanField(default=False)
    type_letters = models.JSONField(
        default=dict, blank=True,
        help_text='Optional per-type letters, e.g. {"outgoing": "ص"}',
    )

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["company", "code"], name="uniq_secretariat_code"),
        ]

    def __str__(self):
        return f"{self.name} ({self.code})"


class SecretariatMember(models.Model):
    """Who may act for a secretariat, and whether they may register letters."""

    secretariat = models.ForeignKey(Secretariat, on_delete=models.CASCADE, related_name="members")
    user = models.ForeignKey(
        "accounts.User", on_delete=models.CASCADE, related_name="office_secretariats",
    )
    can_register = models.BooleanField(default=True)
    is_manager = models.BooleanField(
        default=False,
        help_text="مدیر دبیرخانه (مجاز به حذف نامه ثبت‌شده)",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["secretariat", "user"], name="uniq_secretariat_member"),
        ]

    def __str__(self):
        return f"{self.user} @ {self.secretariat}"


class SecretariatNumberSequence(models.Model):
    """Per company/secretariat/type/year counter, locked during allocation."""

    company = models.ForeignKey("accounts.Company", on_delete=models.CASCADE, related_name="office_number_sequences")
    secretariat = models.ForeignKey(Secretariat, on_delete=models.CASCADE, related_name="sequences")
    correspondence_type = models.CharField(max_length=20)
    year = models.IntegerField()
    last_number = models.IntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["secretariat", "correspondence_type", "year"],
                name="uniq_number_sequence",
            ),
        ]

    def __str__(self):
        return f"{self.secretariat.code}/{self.correspondence_type}/{self.year}: {self.last_number}"


class OfficeTag(BaseModel):
    """Tag / category label for correspondence and circulars (definable in secretariat settings)."""

    CATEGORY_CHOICES = [
        ("general", "عمومی"),
        ("circular", "بخش‌نامه"),
    ]

    name = models.CharField(max_length=100)
    category = models.CharField(max_length=20, choices=CATEGORY_CHOICES, default="general")
    color = models.CharField(max_length=20, default="#3678F6")

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["company", "category", "name"], name="uniq_office_tag"),
        ]

    def __str__(self):
        return f"{self.name} ({self.category})"


class Correspondence(BaseModel):
    """A letter: incoming, outgoing, internal, contract, circular or operational_doc."""

    TYPE_CHOICES = [
        ("incoming", "وارده"),
        ("outgoing", "صادره"),
        ("internal", "داخلی"),
        ("contract", "قرارداد"),
        ("circular", "بخش‌نامه"),
        ("operational_doc", "اسناد عملیاتی"),
    ]
    REGISTRATION_CHOICES = [
        ("draft", "پیش‌نویس"),
        ("registered", "ثبت‌شده"),
        ("cancelled", "لغو‌شده"),
    ]
    STATUS_CHOICES = [
        ("open", "باز"),
        ("in_progress", "در جریان"),
        ("awaiting_reply", "در انتظار پاسخ"),
        ("answered", "پاسخ داده‌شده"),
        ("closed", "بسته‌شده"),
    ]
    PRIORITY_CHOICES = [
        ("low", "کم"),
        ("normal", "عادی"),
        ("high", "زیاد"),
        ("urgent", "فوری"),
    ]
    CONFIDENTIALITY_CHOICES = [
        ("normal", "عادی"),
        ("confidential", "محرمانه"),
        ("highly_confidential", "خیلی محرمانه"),
        ("restricted", "محدود"),
    ]
    SENDER_CHOICES = [
        ("internal", "کاربر داخلی"),
        ("external", "فرستنده بیرونی"),
    ]

    secretariat = models.ForeignKey(
        Secretariat, on_delete=models.SET_NULL, null=True, blank=True, related_name="correspondence",
    )
    correspondence_type = models.CharField(max_length=20, choices=TYPE_CHOICES, default="internal")
    registration_status = models.CharField(max_length=20, choices=REGISTRATION_CHOICES, default="draft")

    registration_number = models.CharField(max_length=50, null=True, blank=True)
    registration_year = models.IntegerField(null=True, blank=True)
    registration_sequence = models.IntegerField(null=True, blank=True)
    registered_at = models.DateTimeField(null=True, blank=True)
    registered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="registered_correspondence",
    )

    subject = models.CharField(max_length=300)
    body = models.TextField(blank=True, default="")

    sender_type = models.CharField(max_length=10, choices=SENDER_CHOICES, default="internal")
    sender_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="sent_correspondence",
    )
    sender_name = models.CharField(max_length=200, blank=True, default="")
    sender_organization = models.CharField(max_length=200, blank=True, default="")
    sender_email = models.EmailField(blank=True, default="")

    letter_date = models.DateField(null=True, blank=True)
    letter_date_jalali = models.CharField(max_length=10, blank=True, default="")
    received_at = models.DateTimeField(null=True, blank=True)

    priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default="normal")
    confidentiality = models.CharField(max_length=20, choices=CONFIDENTIALITY_CHOICES, default="normal")
    current_status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="open")

    due_at = models.DateTimeField(null=True, blank=True)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="owned_correspondence",
    )
    parent_correspondence = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True, related_name="replies",
    )
    tags = models.ManyToManyField(OfficeTag, blank=True, related_name="correspondences")
    extra_data = models.JSONField(default=dict, blank=True)
    draft_alert_sent = models.BooleanField(default=False)
    archived_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["company", "current_status"]),
            models.Index(fields=["company", "correspondence_type"]),
            models.Index(fields=["company", "registration_number"]),
            models.Index(fields=["company", "due_at"]),
            models.Index(
                fields=["company", "archived_at", "-created_at"],
                name="office_corr_comp_arch_created",
            ),
            models.Index(
                fields=["company", "archived_at", "-registered_at"],
                name="office_corr_comp_arch_reg",
            ),
            models.Index(
                fields=["company", "registration_status", "archived_at"],
                name="office_corr_comp_regstatus",
            ),
            models.Index(
                fields=["company", "confidentiality", "archived_at"],
                name="office_corr_comp_conf_arch",
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["company", "registration_number"],
                name="uniq_correspondence_registration_number",
            ),
        ]

    def __str__(self):
        label = self.registration_number or "پیش‌نویس"
        return f"{label} — {self.subject}"


def attachment_upload_to(instance, filename):
    """Random storage name: the user-supplied name never becomes a path."""
    suffix = Path(filename).suffix.lower()
    return f"company_{instance.company_id}/{instance.correspondence_id}/{uuid4().hex}{suffix}"


class CorrespondenceAttachment(models.Model):
    """A private file attached to a letter, reachable only through the API."""

    correspondence = models.ForeignKey(
        Correspondence, on_delete=models.CASCADE, related_name="attachments",
    )
    company = models.ForeignKey(
        "accounts.Company", on_delete=models.CASCADE, related_name="office_attachments",
    )
    file = models.FileField(storage=attachment_storage, upload_to=attachment_upload_to, max_length=255)
    original_name = models.CharField(max_length=255)
    content_type = models.CharField(max_length=100, blank=True, default="")
    size_bytes = models.PositiveBigIntegerField(default=0)
    checksum = models.CharField(max_length=64, blank=True, default="")
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="office_attachments",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["company", "correspondence"]),
        ]

    def __str__(self):
        return f"{self.original_name} ({self.correspondence_id})"


class CorrespondenceRecipient(models.Model):
    """Who receives a letter, and whether it is for action or information."""

    RECIPIENT_CHOICES = [
        ("user", "کاربر"),
        ("team", "تیم"),
        ("division", "بخش"),
        ("external", "بیرونی"),
    ]
    DELIVERY_CHOICES = [
        ("primary", "گیرنده اصلی"),
        ("cc", "رونوشت"),
        ("bcc", "رونوشت مخفی"),
        ("action_required", "نیازمند اقدام"),
        ("information", "جهت اطلاع"),
    ]
    STATUS_CHOICES = [
        ("pending", "در انتظار"),
        ("delivered", "تحویل‌شده"),
        ("read", "خوانده‌شده"),
    ]

    correspondence = models.ForeignKey(Correspondence, on_delete=models.CASCADE, related_name="recipients")
    recipient_type = models.CharField(max_length=10, choices=RECIPIENT_CHOICES, default="user")
    recipient_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True,
        related_name="received_correspondence",
    )
    recipient_team = models.ForeignKey(
        "accounts.Team", on_delete=models.CASCADE, null=True, blank=True, related_name="office_letters",
    )
    recipient_division = models.ForeignKey(
        "accounts.Division", on_delete=models.CASCADE, null=True, blank=True, related_name="office_letters",
    )
    external_name = models.CharField(max_length=200, blank=True, default="")
    external_email = models.EmailField(blank=True, default="")
    delivery_type = models.CharField(max_length=20, choices=DELIVERY_CHOICES, default="primary")
    delivery_status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    delivered_at = models.DateTimeField(null=True, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["id"]
        indexes = [
            models.Index(fields=["recipient_user", "correspondence"], name="office_rcpt_user_corr"),
            models.Index(fields=["recipient_user", "delivery_type"], name="office_rcpt_user_dtype"),
            models.Index(fields=["recipient_user", "delivery_status"], name="office_rcpt_user_dstatus"),
            models.Index(fields=["recipient_team", "correspondence"], name="office_rcpt_team_corr"),
            models.Index(fields=["recipient_division", "correspondence"], name="office_rcpt_div_corr"),
        ]

    def __str__(self):
        return f"{self.correspondence_id} → {self.recipient_user or self.external_name or self.recipient_team}"


class CorrespondenceRoute(models.Model):
    """A referral of a letter to a person, team or division."""

    ROUTE_CHOICES = [
        ("action", "اقدام"),
        ("review", "بررسی"),
        ("information", "اطلاع"),
        ("signature", "امضا"),
        ("response", "پاسخ"),
    ]
    STATUS_CHOICES = [
        ("pending", "در انتظار"),
        ("accepted", "پذیرفته‌شده"),
        ("completed", "انجام‌شده"),
        ("cancelled", "لغو‌شده"),
    ]

    correspondence = models.ForeignKey(Correspondence, on_delete=models.CASCADE, related_name="routes")
    from_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="sent_routes",
    )
    to_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True, related_name="incoming_routes",
    )
    to_team = models.ForeignKey(
        "accounts.Team", on_delete=models.CASCADE, null=True, blank=True, related_name="office_routes",
    )
    to_division = models.ForeignKey(
        "accounts.Division", on_delete=models.CASCADE, null=True, blank=True, related_name="office_routes",
    )
    route_type = models.CharField(max_length=20, choices=ROUTE_CHOICES, default="action")
    instruction = models.TextField(blank=True, default="")
    assigned_at = models.DateTimeField(auto_now_add=True)
    due_at = models.DateTimeField(null=True, blank=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    route_status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")

    class Meta:
        ordering = ["-assigned_at"]
        indexes = [
            models.Index(fields=["to_user", "route_status", "route_type"], name="office_route_user_status_type"),
            models.Index(fields=["from_user", "correspondence"], name="office_route_from_corr"),
            models.Index(fields=["to_team", "correspondence"], name="office_route_team_corr"),
            models.Index(fields=["to_division", "correspondence"], name="office_route_div_corr"),
        ]

    def __str__(self):
        return f"{self.correspondence_id} → {self.to_user or self.to_team or self.to_division}"


class CorrespondenceComment(models.Model):
    """Discussion note attached to a letter."""

    correspondence = models.ForeignKey(Correspondence, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="office_comments")
    body = models.TextField()
    is_internal = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class CorrespondenceAction(models.Model):
    """Immutable log of office actions (register, refer, reply, archive)."""

    correspondence = models.ForeignKey(Correspondence, on_delete=models.CASCADE, related_name="actions")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="office_actions")
    action = models.CharField(max_length=30)
    note = models.TextField(blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class BusinessRecordReference(models.Model):
    """Stable pointer to a record that lives in the business domain."""

    ENTITY_CHOICES = [
        ("customer", "مشتری"),
        ("invoice", "صورت‌حساب"),
        ("receipt", "رسید دریافت"),
        ("payment", "پرداخت"),
        ("opportunity", "فرصت CRM"),
    ]

    company = models.ForeignKey("accounts.Company", on_delete=models.CASCADE, related_name="office_business_refs")
    source_system = models.CharField(max_length=50, default="nexivo_business")
    entity_type = models.CharField(max_length=20, choices=ENTITY_CHOICES)
    source_record_id = models.CharField(max_length=64)
    display_snapshot = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["company", "source_system", "entity_type", "source_record_id"],
                name="uniq_business_reference",
            ),
        ]

    def __str__(self):
        return f"{self.entity_type}:{self.source_record_id}"


class OfficeBusinessLink(models.Model):
    """Join table between an Office object and a business reference."""

    RELATIONSHIP_CHOICES = [
        ("about", "درباره"),
        ("concerns", "مربوط به"),
        ("invoice_for", "صورت‌حساب مربوط"),
        ("payment_for", "پرداخت مربوط"),
        ("customer_context", "زمینه مشتری"),
        ("supporting_evidence", "مستند پشتیبان"),
        ("follow_up_to", "پیگیری"),
        ("discussed_in", "بحث‌شده در"),
    ]

    company = models.ForeignKey("accounts.Company", on_delete=models.CASCADE, related_name="office_business_links")
    office_object_type = models.CharField(max_length=30, default="correspondence")
    office_object_id = models.CharField(max_length=64)
    reference = models.ForeignKey(BusinessRecordReference, on_delete=models.CASCADE, related_name="links")
    relationship_type = models.CharField(max_length=30, choices=RELATIONSHIP_CHOICES, default="about")
    label = models.CharField(max_length=200, blank=True, default="")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["company", "office_object_type", "office_object_id", "reference", "relationship_type"],
                name="uniq_office_business_link",
            ),
        ]

    def __str__(self):
        return f"{self.office_object_type}:{self.office_object_id} → {self.reference}"


class Contract(BaseModel):
    """A registered contract; the office letter is created automatically."""

    CURRENCY_CHOICES = [
        ("IRR", "ریال"),
        ("IRT", "تومان"),
        ("USD", "دلار"),
        ("EUR", "یورو"),
    ]

    secretariat = models.ForeignKey(
        Secretariat, on_delete=models.SET_NULL, null=True, blank=True, related_name="contracts",
    )
    title = models.CharField(max_length=200)
    contract_number = models.CharField(max_length=100, blank=True, default="")
    counterparty = models.CharField(max_length=200)
    amount = models.DecimalField(max_digits=20, decimal_places=0, null=True, blank=True)
    currency = models.CharField(max_length=5, choices=CURRENCY_CHOICES, default="IRR")
    start_date_jalali = models.CharField(max_length=10, blank=True, default="")
    end_date_jalali = models.CharField(max_length=10, blank=True, default="")
    description = models.TextField(blank=True, default="")
    correspondence = models.OneToOneField(
        Correspondence, on_delete=models.SET_NULL, null=True, blank=True, related_name="contract",
    )

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} — {self.counterparty}"


class OfficeReminder(BaseModel):
    """Scheduled reminder inside Office automation with optional attached document, transaction, or Orbit message."""

    STATUS_CHOICES = [
        ("pending", "در انتظار"),
        ("triggered", "اعلان شده"),
        ("done", "انجام شده"),
    ]
    ENTITY_TYPE_CHOICES = [
        ("", "بدون پیوست"),
        ("correspondence", "سند / نامه اداری"),
        ("invoice", "صورت‌حساب"),
        ("payment", "پرداخت"),
        ("orbit_message", "پیام اوربیت"),
    ]

    title = models.CharField(max_length=250)
    description = models.TextField(blank=True, default="")
    remind_at = models.DateTimeField()
    remind_at_jalali = models.CharField(max_length=25, blank=True, default="")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="created_office_reminders",
    )
    target_user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True,
        related_name="assigned_office_reminders",
    )

    linked_entity_type = models.CharField(max_length=30, choices=ENTITY_TYPE_CHOICES, blank=True, default="")
    linked_entity_id = models.CharField(max_length=64, blank=True, default="")
    linked_label = models.CharField(max_length=250, blank=True, default="")
    triggered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["remind_at"]
        indexes = [
            models.Index(fields=["company", "status", "remind_at"]),
            models.Index(fields=["created_by", "status"]),
        ]

    def __str__(self):
        return f"{self.title} ({self.remind_at_jalali or self.remind_at})"


class LetterTemplate(BaseModel):
    """Pre-defined or user-uploaded templates for outgoing/internal letters."""

    TYPE_CHOICES = [
        ("outgoing", "صادره"),
        ("internal", "داخلی"),
        ("circular", "بخش‌نامه"),
        ("contract", "قرارداد"),
        ("operational_doc", "اسناد عملیاتی"),
    ]

    title = models.CharField(max_length=200, verbose_name="عنوان قالب")
    template_type = models.CharField(
        max_length=50, choices=TYPE_CHOICES, default="outgoing", verbose_name="نوع نامه"
    )
    subject_template = models.CharField(
        max_length=300, blank=True, default="", verbose_name="قالب موضوع"
    )
    body_template = models.TextField(blank=True, default="", verbose_name="قالب متن")
    is_default = models.BooleanField(default=False, verbose_name="پیش‌فرض سیستم")

    class Meta:
        ordering = ["-is_default", "title"]
        constraints = [
            models.UniqueConstraint(
                fields=["company", "title"], name="uniq_letter_template_title_per_company"
            ),
        ]

    def __str__(self):
        return f"{self.title} ({self.get_template_type_display()})"



# ─────────────────────────────────────────────────────────────────────────────
# مرخصی و ماموریت کارکنان (با زنجیرهٔ تأیید: سرپرست تیم → مدیر واحد → مدیر اداری)
# ─────────────────────────────────────────────────────────────────────────────


class StaffRequest(BaseModel):
    """درخواست مرخصی یا ماموریت یک کارمند همراه با وضعیت گردش تأیید."""

    KIND_LEAVE = "leave"
    KIND_MISSION = "mission"
    KIND_CHOICES = [
        (KIND_LEAVE, "مرخصی"),
        (KIND_MISSION, "ماموریت"),
    ]

    MODE_DAILY = "daily"
    MODE_HOURLY = "hourly"
    MODE_CHOICES = [
        (MODE_DAILY, "روزانه"),
        (MODE_HOURLY, "ساعتی"),
    ]

    STATUS_PENDING = "pending"
    STATUS_APPROVED = "approved"
    STATUS_REJECTED = "rejected"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_PENDING, "در انتظار تأیید"),
        (STATUS_APPROVED, "تأیید و ثبت شده"),
        (STATUS_REJECTED, "رد شده"),
        (STATUS_CANCELLED, "لغو شده"),
    ]

    TRANSPORT_CHOICES = [
        ("personal", "وسیلهٔ شخصی"),
        ("company", "خودروی شرکت"),
        ("taxi", "تاکسی / آژانس"),
        ("public", "حمل‌ونقل عمومی"),
        ("other", "سایر"),
    ]

    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="office_staff_requests",
        verbose_name="درخواست‌کننده",
    )
    request_type = models.CharField(
        max_length=20, choices=KIND_CHOICES, verbose_name="نوع درخواست"
    )
    mode = models.CharField(
        max_length=20, choices=MODE_CHOICES, default=MODE_DAILY, verbose_name="روزانه / ساعتی"
    )
    start_date = models.DateField(verbose_name="تاریخ شروع")
    end_date = models.DateField(verbose_name="تاریخ پایان")
    start_time = models.TimeField(null=True, blank=True, verbose_name="ساعت شروع")
    end_time = models.TimeField(null=True, blank=True, verbose_name="ساعت پایان")

    reason = models.TextField(blank=True, default="", verbose_name="توضیحات / علت")

    # فقط برای ماموریت
    mission_description = models.TextField(blank=True, default="", verbose_name="شرح ماموریت")
    mission_location = models.CharField(
        max_length=200, blank=True, default="", verbose_name="محل ماموریت"
    )
    transport = models.CharField(
        max_length=20, choices=TRANSPORT_CHOICES, blank=True, default="", verbose_name="نوع ایاب و ذهاب"
    )

    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING, verbose_name="وضعیت"
    )
    registered_at = models.DateTimeField(null=True, blank=True, verbose_name="زمان ثبت نهایی")
    registered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        verbose_name="ثبت‌کننده",
    )

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "درخواست مرخصی / ماموریت"
        verbose_name_plural = "درخواست‌های مرخصی و ماموریت"
        indexes = [
            models.Index(fields=["company", "request_type", "status"]),
            models.Index(fields=["company", "requester"]),
        ]

    def __str__(self):
        return f"{self.get_request_type_display()} {self.start_date} — {self.requester}"

    # ── محاسبات ────────────────────────────────────────────────────────────
    @property
    def days(self):
        if not (self.start_date and self.end_date):
            return 0
        return (self.end_date - self.start_date).days + 1

    @property
    def hours(self):
        if self.mode != self.MODE_HOURLY or not (self.start_time and self.end_time):
            return 0
        start = self.start_time.hour * 60 + self.start_time.minute
        end = self.end_time.hour * 60 + self.end_time.minute
        diff = end - start
        if diff < 0:
            diff += 24 * 60
        return round(diff / 60, 2)

    @property
    def current_approval(self):
        return self.approvals.filter(status=StaffRequestApproval.STATUS_PENDING).order_by("step").first()

    @property
    def current_step_display(self):
        approval = self.current_approval
        if not approval:
            return self.get_status_display()
        return approval.get_role_display()


class StaffRequestApproval(models.Model):
    """یک مرحله از گردش تأیید درخواست مرخصی/ماموریت."""

    ROLE_TEAM_LEAD = "team_lead"
    ROLE_DIVISION_MANAGER = "division_manager"
    ROLE_OFFICE_MANAGER = "office_manager"
    ROLE_CHOICES = [
        (ROLE_TEAM_LEAD, "سرپرست تیم"),
        (ROLE_DIVISION_MANAGER, "مدیر واحد"),
        (ROLE_OFFICE_MANAGER, "مدیر اداری"),
    ]

    STATUS_PENDING = "pending"
    STATUS_APPROVED = "approved"
    STATUS_REJECTED = "rejected"
    STATUS_CHOICES = [
        (STATUS_PENDING, "در انتظار"),
        (STATUS_APPROVED, "تأیید شده"),
        (STATUS_REJECTED, "رد شده"),
    ]

    request = models.ForeignKey(
        StaffRequest, on_delete=models.CASCADE, related_name="approvals", verbose_name="درخواست"
    )
    step = models.PositiveSmallIntegerField(default=1, verbose_name="ترتیب")
    role = models.CharField(max_length=30, choices=ROLE_CHOICES, verbose_name="نقش تأییدکننده")
    approver = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="office_staff_approvals",
        verbose_name="تأییدکننده",
    )
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING, verbose_name="وضعیت"
    )
    note = models.CharField(max_length=300, blank=True, default="", verbose_name="یادداشت")
    acted_at = models.DateTimeField(null=True, blank=True, verbose_name="زمان اقدام")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["step"]
        verbose_name = "مرحلهٔ تأیید"
        verbose_name_plural = "مراحل تأیید"
        constraints = [
            models.UniqueConstraint(fields=["request", "step"], name="uniq_staff_request_step"),
        ]

    def __str__(self):
        return f"{self.request_id} · {self.get_role_display()} · {self.get_status_display()}"


# ─────────────────────────────────────────────────────────────────────────────
# تختهٔ وظایف تیمی (شبیه WeKan): برد → ستون → کارت، با عضو، ترکینگ زمان و یادآور
# ─────────────────────────────────────────────────────────────────────────────


class TaskBoard(BaseModel):
    """برد وظایف یک واحد یا تیم."""

    VISIBILITY_COMPANY = "company"
    VISIBILITY_DIVISION = "division"
    VISIBILITY_TEAM = "team"
    VISIBILITY_MEMBERS = "members"
    VISIBILITY_CHOICES = [
        (VISIBILITY_COMPANY, "کل شرکت"),
        (VISIBILITY_DIVISION, "واحد سازمانی"),
        (VISIBILITY_TEAM, "تیم"),
        (VISIBILITY_MEMBERS, "فقط اعضا"),
    ]

    name = models.CharField(max_length=150, verbose_name="نام برد")
    description = models.TextField(blank=True, default="", verbose_name="توضیحات")
    cover_image = models.ImageField(
        upload_to="boards/", blank=True, null=True, verbose_name="تصویر برد"
    )
    visibility = models.CharField(
        max_length=20, choices=VISIBILITY_CHOICES, default=VISIBILITY_TEAM, verbose_name="دامنهٔ دسترسی"
    )
    division = models.ForeignKey(
        "accounts.Division", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="task_boards", verbose_name="واحد",
    )
    team = models.ForeignKey(
        "accounts.Team", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="task_boards", verbose_name="تیم",
    )
    is_active = models.BooleanField(default=True, verbose_name="فعال")
    reminder_enabled = models.BooleanField(default=True, verbose_name="یادآوری فعال")
    reminder_hours_before = models.PositiveSmallIntegerField(
        default=24, verbose_name="یادآوری چند ساعت قبل از سررسید"
    )
    remind_overdue = models.BooleanField(default=True, verbose_name="یادآوری کارهای عقب‌افتاده")

    class Meta:
        ordering = ["name"]
        verbose_name = "برد وظایف"
        verbose_name_plural = "بردهای وظایف"
        indexes = [models.Index(fields=["company", "is_active"])]

    def __str__(self):
        return self.name


class BoardMember(models.Model):
    """عضویت یک کاربر در برد؛ مدیر برد اجازهٔ ویرایش برد و اعضا را دارد."""

    ROLE_MANAGER = "manager"
    ROLE_MEMBER = "member"
    ROLE_CHOICES = [
        (ROLE_MANAGER, "مدیر برد"),
        (ROLE_MEMBER, "عضو"),
    ]

    board = models.ForeignKey(TaskBoard, on_delete=models.CASCADE, related_name="members")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="task_board_memberships"
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_MEMBER)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
        verbose_name = "عضو برد"
        verbose_name_plural = "اعضای برد"
        constraints = [
            models.UniqueConstraint(fields=["board", "user"], name="uniq_board_member"),
        ]

    def __str__(self):
        return f"{self.user} @ {self.board}"


class BoardColumn(models.Model):
    """ستون برد (مثل «در انتظار»، «در انجام»، «انجام‌شده»)."""

    board = models.ForeignKey(TaskBoard, on_delete=models.CASCADE, related_name="columns")
    name = models.CharField(max_length=100)
    position = models.PositiveIntegerField(default=0)
    is_done = models.BooleanField(default=False, help_text="کارت این ستون انجام‌شده حساب می‌شود")

    class Meta:
        ordering = ["position", "id"]
        verbose_name = "ستون برد"
        verbose_name_plural = "ستون‌های برد"

    def __str__(self):
        return f"{self.board} / {self.name}"


class BoardCard(models.Model):
    """یک کارت وظیفه در ستون یک برد."""

    PRIORITY_CHOICES = [
        ("low", "کم"),
        ("normal", "عادی"),
        ("high", "زیاد"),
        ("urgent", "فوری"),
    ]

    board = models.ForeignKey(TaskBoard, on_delete=models.CASCADE, related_name="cards")
    column = models.ForeignKey(BoardColumn, on_delete=models.CASCADE, related_name="cards")
    title = models.CharField(max_length=250)
    description = models.TextField(blank=True, default="")
    priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default="normal")
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="assigned_board_cards", verbose_name="مسئول کار",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="created_board_cards",
    )
    due_at = models.DateTimeField(null=True, blank=True, verbose_name="سررسید")
    due_at_jalali = models.CharField(max_length=10, blank=True, default="")
    position = models.PositiveIntegerField(default=0)
    is_archived = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    time_estimate_minutes = models.PositiveIntegerField(null=True, blank=True)
    # جلوگیری از تکرار یادآوری برای همان سررسید
    reminder_sent_for = models.DateTimeField(null=True, blank=True)
    overdue_reminded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["position", "id"]
        verbose_name = "کارت وظیفه"
        verbose_name_plural = "کارت‌های وظیفه"
        indexes = [
            models.Index(fields=["board", "column"]),
            models.Index(fields=["assignee", "is_archived"]),
            models.Index(fields=["due_at"]),
        ]

    def __str__(self):
        return self.title

    @property
    def is_done(self):
        return bool(self.column and self.column.is_done)

    @property
    def is_overdue(self):
        from django.utils import timezone

        return bool(self.due_at and not self.is_done and self.due_at < timezone.now())


class BoardCardComment(models.Model):
    card = models.ForeignKey(BoardCard, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="board_card_comments"
    )
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class BoardTimeEntry(models.Model):
    """ثبت زمان: تایمر باز (ended_at خالی) یا ثبت دستی (minutes پر)."""

    card = models.ForeignKey(BoardCard, on_delete=models.CASCADE, related_name="time_entries")
    company = models.ForeignKey(
        "accounts.Company", on_delete=models.CASCADE, related_name="board_time_entries"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="board_time_entries"
    )
    started_at = models.DateTimeField(default=timezone.now)
    ended_at = models.DateTimeField(null=True, blank=True)
    minutes = models.PositiveIntegerField(default=0)
    note = models.CharField(max_length=300, blank=True, default="")
    is_manual = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-started_at"]
        indexes = [models.Index(fields=["card", "user"])]

    @property
    def is_running(self):
        return self.ended_at is None

    def duration_minutes(self):
        if self.ended_at is None:
            from django.utils import timezone as tz

            return max(0, int((tz.now() - self.started_at).total_seconds() // 60))
        return self.minutes


class BoardCardEvent(models.Model):
    """تاریخچهٔ تغییرات کارت."""

    card = models.ForeignKey(BoardCard, on_delete=models.CASCADE, related_name="events")
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="board_card_events"
    )
    action = models.CharField(max_length=30)
    note = models.CharField(max_length=300, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


# ─────────────────────────────────────────────────────────────────────────────
# تقویم و جلسات
# ─────────────────────────────────────────────────────────────────────────────


class CalendarEvent(BaseModel):
    """رویداد تقویم: جلسه، یادآور یا رویداد عمومی؛ با تکرار اختیاری."""

    EVENT_TYPE_CHOICES = [
        ("meeting", "جلسه"),
        ("reminder", "یادآور"),
        ("event", "رویداد"),
    ]
    RECURRENCE_CHOICES = [
        ("none", "بدون تکرار"),
        ("daily", "روزانه"),
        ("weekly", "هفتگی"),
        ("monthly", "ماهانه"),
    ]
    STATUS_CHOICES = [
        ("active", "فعال"),
        ("cancelled", "لغوشده"),
    ]

    title = models.CharField(max_length=250, verbose_name="عنوان")
    description = models.TextField(blank=True, default="", verbose_name="توضیحات")
    event_type = models.CharField(
        max_length=20, choices=EVENT_TYPE_CHOICES, default="meeting", verbose_name="نوع"
    )
    starts_at = models.DateTimeField(verbose_name="شروع")
    ends_at = models.DateTimeField(verbose_name="پایان")
    all_day = models.BooleanField(default=False, verbose_name="تمام‌روز")
    location = models.CharField(max_length=250, blank=True, default="", verbose_name="مکان")
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default="active", verbose_name="وضعیت"
    )
    recurrence = models.CharField(
        max_length=20, choices=RECURRENCE_CHOICES, default="none", verbose_name="تکرار"
    )
    recurrence_until = models.DateField(null=True, blank=True, verbose_name="پایان تکرار")

    class Meta:
        ordering = ["starts_at", "id"]
        verbose_name = "رویداد تقویم"
        verbose_name_plural = "رویدادهای تقویم"
        indexes = [
            models.Index(fields=["company", "starts_at"]),
            models.Index(fields=["company", "status"]),
        ]

    def __str__(self):
        return self.title


class CalendarEventAttendee(models.Model):
    """دعوت‌شدهٔ یک رویداد و پاسخ او."""

    RESPONSE_CHOICES = [
        ("pending", "در انتظار"),
        ("accepted", "پذیرفتم"),
        ("declined", "رد کردم"),
        ("tentative", "شاید"),
    ]

    event = models.ForeignKey(CalendarEvent, on_delete=models.CASCADE, related_name="attendees")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="calendar_invitations",
        null=True, blank=True,
    )
    guest_name = models.CharField(max_length=200, blank=True, default="", verbose_name="نام مهمان")
    guest_email = models.EmailField(blank=True, default="", verbose_name="ایمیل مهمان")
    response = models.CharField(max_length=20, choices=RESPONSE_CHOICES, default="pending")
    is_organizer = models.BooleanField(default=False)
    invited_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["id"]
        verbose_name = "دعوت‌شدهٔ رویداد"
        verbose_name_plural = "دعوت‌شدگان رویداد"
        constraints = [
            models.UniqueConstraint(
                fields=["event", "user"], condition=models.Q(user__isnull=False),
                name="uniq_calendar_attendee",
            ),
            models.UniqueConstraint(
                fields=["event", "guest_email"], condition=models.Q(user__isnull=True),
                name="uniq_calendar_guest_attendee",
            ),
        ]

    @property
    def is_guest(self):
        return self.user_id is None

    @property
    def display_name(self):
        if self.user_id:
            return self.user.get_full_name() or self.user.username
        return self.guest_name or self.guest_email

    def __str__(self):
        return f"{self.display_name} @ {self.event}"


class CalendarEventCancellation(models.Model):
    """لغو یک رخداد از سری تکرارشونده (بر اساس تاریخ محلی رخداد)."""

    event = models.ForeignKey(CalendarEvent, on_delete=models.CASCADE, related_name="cancellations")
    occurrence_date = models.DateField()
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="calendar_cancellations",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["occurrence_date"]
        constraints = [
            models.UniqueConstraint(
                fields=["event", "occurrence_date"], name="uniq_calendar_cancellation"
            ),
        ]


class CalendarEventReminderLog(models.Model):
    """ثبت ارسال یادآوری برای یک رخداد و نوع آن تا تکرار نشود."""

    event = models.ForeignKey(CalendarEvent, on_delete=models.CASCADE, related_name="reminder_logs")
    occurrence_start = models.DateTimeField()
    kind = models.CharField(max_length=10)  # "24h" or "1h"
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["event", "occurrence_start", "kind"], name="uniq_calendar_reminder_log"
            ),
        ]


class MeetingMinutes(models.Model):
    """صورت‌جلسهٔ یک رویداد از نوع جلسه (یک‌به‌یک)."""

    event = models.OneToOneField(
        CalendarEvent, on_delete=models.CASCADE, related_name="minutes"
    )
    agenda = models.TextField(blank=True, default="", verbose_name="دستور جلسه")
    minutes = models.TextField(blank=True, default="", verbose_name="متن صورت‌جلسه")
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="updated_meeting_minutes",
    )
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"صورت‌جلسه: {self.event}"


class MeetingDecision(models.Model):
    """مصوبهٔ جلسه؛ می‌تواند به کارت برد وظایف تبدیل شود."""

    minutes = models.ForeignKey(
        MeetingMinutes, on_delete=models.CASCADE, related_name="decisions"
    )
    title = models.CharField(max_length=250, verbose_name="عنوان مصوبه")
    description = models.TextField(blank=True, default="", verbose_name="شرح")
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="meeting_decisions", verbose_name="مسئول پیگیری",
    )
    due_date = models.DateField(null=True, blank=True, verbose_name="سررسید")
    due_date_jalali = models.CharField(max_length=10, blank=True, default="")
    board_card = models.ForeignKey(
        BoardCard, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="meeting_decisions", verbose_name="کارت برد",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="created_meeting_decisions",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.title
