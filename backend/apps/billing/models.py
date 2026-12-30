"""
Billing domain for Kerman Khodro Travel.

Implements the schema of the "KKTCOIG WEB REPLICATION SPECIFICATION"
(docs/kktcoig-spec sections 3.1 - 3.13). Amounts are integers in Rial,
dates are stored Gregorian and rendered Jalali, and every generated
document is kept twice (DB BLOB + disk file).
"""

from django.conf import settings
from django.core.validators import RegexValidator
from django.db import models


class Payer(models.Model):
    """Companies / customers (spec 3.2). Code is the natural key (1-5 digits)."""

    CUSTOMER_TYPES = [
        ("legal", "حقوقی"),
        ("person", "حقیقی"),
    ]

    code = models.CharField(
        max_length=5,
        primary_key=True,
        verbose_name="کد",
        validators=[RegexValidator(r"^\d{1,5}$", "کد شرکت باید ۱ تا ۵ رقم باشد.")],
    )
    name = models.CharField(max_length=100, verbose_name="نام")
    parent = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="children",
        verbose_name="شرکت مادر",
    )
    national_id = models.CharField(max_length=20, blank=True, default="", verbose_name="شناسه ملی")
    economic_code = models.CharField(max_length=20, blank=True, default="", verbose_name="کد اقتصادی")
    registration_number = models.CharField(
        max_length=20, blank=True, default="", verbose_name="شماره ثبت"
    )
    address = models.TextField(blank=True, default="", verbose_name="آدرس")
    postal_code = models.CharField(max_length=20, blank=True, default="", verbose_name="کد پستی")
    phone = models.CharField(max_length=20, blank=True, default="", verbose_name="تلفن")
    mobile = models.CharField(max_length=20, blank=True, default="", verbose_name="موبایل")
    email = models.CharField(max_length=100, blank=True, default="", verbose_name="ایمیل")
    customer_type = models.CharField(
        max_length=10,
        choices=CUSTOMER_TYPES,
        default="legal",
        verbose_name="نوع مشتری",
    )
    is_active = models.BooleanField(default=True, verbose_name="فعال")

    class Meta:
        verbose_name = "مشتری / شرکت"
        verbose_name_plural = "مشتریان / شرکت‌ها"
        ordering = ["code"]

    def __str__(self):
        return f"{self.code} - {self.name}"

    def clean(self):
        from django.core.exceptions import ValidationError

        if self.parent_id and self.parent_id == self.code:
            # Spec 5.6: setting a company as its own parent is silently nulled.
            self.parent_id = None
        if not (self.code or "").isdigit() or len(self.code) > 5:
            raise ValidationError({"code": "کد شرکت باید ۱ تا ۵ رقم باشد."})

    def save(self, *args, **kwargs):
        if self.parent_id and self.parent_id == self.code:
            self.parent_id = None
        super().save(*args, **kwargs)


class Invoice(models.Model):
    """Flat invoice row produced per generated service file (spec 3.3)."""

    letter_number = models.CharField(max_length=50, verbose_name="شماره نامه")
    payer = models.CharField(max_length=100, verbose_name="شرکت")
    payer_code = models.CharField(max_length=5, verbose_name="کد شرکت")
    invoice_type = models.CharField(max_length=50, verbose_name="نوع خدمت")
    amount = models.BigIntegerField(verbose_name="مبلغ (ریال)")
    issue_date = models.DateField(verbose_name="تاریخ صدور")
    period_range = models.CharField(max_length=150, blank=True, default="", verbose_name="بازه تاریخی")
    start_date = models.DateField(null=True, blank=True, verbose_name="تاریخ شروع")
    end_date = models.DateField(null=True, blank=True, verbose_name="تاریخ پایان")
    file_path = models.CharField(max_length=500, blank=True, default="", verbose_name="مسیر فایل")
    description = models.CharField(max_length=500, blank=True, default="", verbose_name="توضیحات")
    created_at = models.DateTimeField(auto_now_add=True)
    # An issued invoice is never deleted: it is reversed in place so its letter
    # number stays taken and the audit trail keeps pointing at a real row.
    reversed_at = models.DateTimeField(null=True, blank=True, verbose_name="زمان ابطال")
    reversed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reversed_invoices",
        verbose_name="ابطان",
    )
    reversal_reason = models.CharField(max_length=500, blank=True, default="", verbose_name="دلیل ابطال")
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="requested_invoices",
        verbose_name="درخواست‌دهنده",
    )
    payment_reminder_at = models.DateTimeField(null=True, blank=True, verbose_name="زمان یادآور پرداخت")
    payment_reminder_sent = models.BooleanField(default=False, verbose_name="ارسال یادآور پرداخت")

    class Meta:
        verbose_name = "صورتحساب"
        verbose_name_plural = "صورتحساب‌ها"
        ordering = ["-issue_date", "-id"]
        indexes = [
            models.Index(fields=["payer_code"], name="idx_invoices_payer_code"),
            models.Index(fields=["letter_number"], name="idx_invoices_letter_number"),
            models.Index(fields=["issue_date"], name="idx_invoices_issue_date"),
        ]

    @property
    def is_reversed(self) -> bool:
        return self.reversed_at is not None

    def __str__(self):
        return f"{self.letter_number} - {self.payer}"


class Payment(models.Model):
    """Received payment from a payer (spec 3.4)."""

    payment_code = models.CharField(max_length=20, blank=True, default="", verbose_name="کد پرداخت")
    payer_code = models.CharField(max_length=5, verbose_name="کد شرکت")
    payer_name = models.CharField(max_length=100, verbose_name="شرکت")
    payment_date = models.DateField(verbose_name="تاریخ پرداخت")
    amount = models.BigIntegerField(verbose_name="مبلغ (ریال)")
    tracking_number = models.CharField(
        max_length=50, blank=True, default="", verbose_name="شماره پیگیری"
    )
    description = models.CharField(max_length=500, blank=True, default="", verbose_name="توضیحات")
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="registered_payments",
        verbose_name="ثبت‌کننده",
    )
    # Client-supplied retry token: a second POST with the same key returns the
    # row that was already booked instead of charging the payer twice.
    idempotency_key = models.CharField(
        max_length=100, null=True, blank=True, verbose_name="کلید یکتایی درخواست"
    )

    class Meta:
        verbose_name = "پرداخت"
        verbose_name_plural = "پرداخت‌ها"
        ordering = ["-payment_date", "-id"]
        indexes = [models.Index(fields=["payer_code"], name="idx_payments_payer_code")]
        constraints = [
            models.UniqueConstraint(
                fields=["created_by", "idempotency_key"], name="uniq_payment_idempotency"
            )
        ]

    def __str__(self):
        return f"{self.payer_name} - {self.amount}"


class ManualDebt(models.Model):
    """Manually registered debt of a payer (spec 3.5)."""

    payer_code = models.CharField(max_length=5, verbose_name="کد شرکت")
    description = models.CharField(max_length=200, verbose_name="شرح")
    amount = models.BigIntegerField(verbose_name="مبلغ (ریال)")
    date = models.DateField(verbose_name="تاریخ")
    notes = models.CharField(max_length=500, blank=True, default="", verbose_name="یادداشت")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "بدهی دستی"
        verbose_name_plural = "بدهی‌های دستی"
        ordering = ["-date", "-id"]

    def __str__(self):
        return f"{self.payer_code} - {self.description}"


class Credit(models.Model):
    """Credit note in favour of the payer (spec 3.6)."""

    payer_code = models.CharField(max_length=5, verbose_name="کد شرکت")
    amount = models.BigIntegerField(verbose_name="مبلغ (ریال)")
    credit_date = models.DateField(verbose_name="تاریخ اعتبار")
    description = models.CharField(max_length=200, blank=True, default="", verbose_name="شرح")
    invoice_number = models.CharField(
        max_length=50, blank=True, default="", verbose_name="شماره صورتحساب"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "اعتبار"
        verbose_name_plural = "اعتبارها"
        ordering = ["-credit_date", "-id"]

    def __str__(self):
        return f"{self.payer_code} - {self.amount}"


class LetterSequence(models.Model):
    """Last used letter number per payer per Jalali year (spec 3.7)."""

    payer_code = models.CharField(max_length=5, verbose_name="کد شرکت")
    year = models.CharField(max_length=2, verbose_name="سال (دو رقم شمسی)")
    last_number = models.IntegerField(default=0, verbose_name="آخرین شماره")

    class Meta:
        verbose_name = "شمارنده نامه"
        verbose_name_plural = "شمارنده‌های نامه"
        constraints = [
            models.UniqueConstraint(fields=["payer_code", "year"], name="uniq_letter_sequence"),
        ]

    def __str__(self):
        return f"{self.payer_code}/{self.year}: {self.last_number}"


class AvailableLetterNumber(models.Model):
    """Recycled (deleted-invoice) letter numbers (spec 3.8)."""

    payer_code = models.CharField(max_length=5, verbose_name="کد شرکت")
    year = models.CharField(max_length=2, verbose_name="سال (دو رقم شمسی)")
    number = models.IntegerField(verbose_name="شماره آزاد")

    class Meta:
        verbose_name = "شماره آزاد نامه"
        verbose_name_plural = "شماره‌های آزاد نامه"
        constraints = [
            models.UniqueConstraint(
                fields=["payer_code", "year", "number"], name="uniq_available_letter_number"
            ),
        ]
        ordering = ["number"]

    def __str__(self):
        return f"{self.payer_code}/{self.year}: {self.number}"


class CompanySettings(models.Model):
    """Singleton: letterhead of the issuing company (spec 3.9)."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    company_name = models.CharField(max_length=200, blank=True, default="", verbose_name="نام شرکت")
    national_id = models.CharField(max_length=20, blank=True, default="", verbose_name="شناسه ملی")
    economic_code = models.CharField(max_length=20, blank=True, default="", verbose_name="کد اقتصادی")
    registration_number = models.CharField(
        max_length=20, blank=True, default="", verbose_name="شماره ثبت"
    )
    address = models.TextField(blank=True, default="", verbose_name="آدرس")
    postal_code = models.CharField(max_length=20, blank=True, default="", verbose_name="کد پستی")
    phone = models.CharField(max_length=20, blank=True, default="", verbose_name="تلفن")
    bank_name1 = models.CharField(max_length=100, blank=True, default="", verbose_name="بانک ۱")
    account_number1 = models.CharField(
        max_length=50, blank=True, default="", verbose_name="شماره حساب ۱"
    )
    shaba_number1 = models.CharField(
        max_length=50, blank=True, default="", verbose_name="شبا ۱"
    )
    bank_name2 = models.CharField(max_length=100, blank=True, default="", verbose_name="بانک ۲")
    account_number2 = models.CharField(
        max_length=50, blank=True, default="", verbose_name="شماره حساب ۲"
    )
    shaba_number2 = models.CharField(
        max_length=50, blank=True, default="", verbose_name="شبا ۲"
    )
    word_template_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="قالب Word اعلامیه بدهی (اصلی)",
        help_text="فایل .docx با placeholderهای {{ }} که به‌جای قالب داخلی استفاده می‌شود.",
    )
    word_template_subsidiary_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="قالب Word اعلامیه بدهی (شرکت زیرمجموعه)",
    )
    word_template_credit_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="قالب Word اعلامیه بستانکاری",
    )
    word_template_plain_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="قالب Word بدون سربرگ اعلامیه بدهی (اصلی)",
        help_text="نسخه خام و بدون سربرگ، امضا و مهر برای دریافت نامه خام.",
    )
    word_template_subsidiary_plain_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="قالب Word بدون سربرگ اعلامیه بدهی (شرکت زیرمجموعه)",
        help_text="نسخه خام و بدون سربرگ، امضا و مهر برای دریافت نامه خام.",
    )
    word_template_credit_plain_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="قالب Word بدون سربرگ اعلامیه بستانکاری",
        help_text="نسخه خام و بدون سربرگ، امضا و مهر برای دریافت نامه خام.",
    )
    letterhead_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="تصویر سربرگ نامه اداری",
        help_text="تصویر سربرگ رسمی باکیفیت برای پس‌زمینه چاپ نامه‌های اداری و مکاتبات صادره.",
    )
    letterhead_docx_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="قالب Word سربرگ اداری",
    )
    letterhead_config = models.JSONField(
        default=dict,
        blank=True,
        verbose_name="پیکربندی موقعیت سربرگ",
        help_text="مختصات قرارگیری شماره، تاریخ و پیوست و حاشیه‌های متن روی سربرگ.",
    )
    legal_note = models.TextField(
        blank=True,
        default="",
        verbose_name="متن پانویس قانونی",
        help_text="در انتهای هر سه اعلامیه چاپ می‌شود.",
    )
    logo_path = models.CharField(max_length=500, blank=True, default="", verbose_name="لوگو")
    signature_path = models.CharField(max_length=500, blank=True, default="", verbose_name="امضا")
    stamp_path = models.CharField(max_length=500, blank=True, default="", verbose_name="مهر")
    manager_name = models.CharField(max_length=100, blank=True, default="", verbose_name="نام مدیر")
    manager_position = models.CharField(
        max_length=100, blank=True, default="", verbose_name="سمت مدیر"
    )
    approved_output_path = models.CharField(
        max_length=500,
        blank=True,
        default="",
        verbose_name="مسیر ذخیره فایل‌های تأییدشده",
        help_text="اگر خالی باشد از MEDIA_ROOT/approved استفاده می‌شود.",
    )

    class Meta:
        verbose_name = "تنظیمات شرکت"
        verbose_name_plural = "تنظیمات شرکت"

    def save(self, *args, **kwargs):
        self.id = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def __str__(self):
        return self.company_name or "تنظیمات شرکت"


class ApprovalRequest(models.Model):
    """Invoice issuance request flowing through approval (spec 3.10)."""

    STATUS_PENDING = "pending"
    STATUS_APPROVED = "approved"
    STATUS_REJECTED = "rejected"
    STATUS_CHOICES = [
        (STATUS_PENDING, "در انتظار تأیید"),
        (STATUS_APPROVED, "تأیید شده"),
        (STATUS_REJECTED, "رد شده"),
    ]

    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="billing_requests",
        verbose_name="درخواست‌دهنده",
    )
    requester_name = models.CharField(max_length=50, verbose_name="نام درخواست‌دهنده")
    payer_code = models.CharField(max_length=5, verbose_name="کد شرکت")
    payer_name = models.CharField(max_length=100, verbose_name="نام شرکت")
    service_type = models.CharField(max_length=50, verbose_name="نوع خدمت")
    letter_number = models.CharField(max_length=50, verbose_name="شماره نامه")
    letter_date = models.CharField(max_length=20, verbose_name="تاریخ نامه (شمسی)")
    start_day = models.IntegerField(verbose_name="از روز")
    end_day = models.IntegerField(verbose_name="تا روز")
    month = models.CharField(max_length=20, verbose_name="ماه")
    year = models.IntegerField(verbose_name="سال")
    period_range = models.CharField(max_length=100, verbose_name="بازه")
    service_data = models.JSONField(default=list, blank=True, verbose_name="داده خدمات")
    flight_data = models.JSONField(default=list, blank=True, verbose_name="داده پرواز")
    train_data = models.JSONField(default=list, blank=True, verbose_name="داده قطار")
    hotel_data = models.JSONField(default=list, blank=True, verbose_name="داده هتل")
    reserved_numbers = models.JSONField(default=list, blank=True, verbose_name="شماره‌های رزرو")
    service_letters = models.JSONField(
        default=dict, blank=True, verbose_name="شماره نامه هر خدمت"
    )
    service_category = models.CharField(
        max_length=100, blank=True, default="", verbose_name="دسته خدمت"
    )
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING, verbose_name="وضعیت"
    )
    rejection_reason = models.CharField(
        max_length=500, blank=True, default="", verbose_name="دلیل رد"
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="billing_approvals",
        verbose_name="تأییدکننده",
    )
    approved_at = models.DateTimeField(null=True, blank=True, verbose_name="زمان تأیید")
    generation_completed_at = models.DateTimeField(
        null=True, blank=True, verbose_name="زمان پایان تولید فایل"
    )
    generation_error = models.TextField(blank=True, default="", verbose_name="خطای تولید")
    payment_reminder_at = models.DateTimeField(null=True, blank=True, verbose_name="زمان یادآور پرداخت")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "درخواست صدور"
        verbose_name_plural = "درخواست‌های صدور"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status"], name="idx_approval_status"),
            models.Index(fields=["requester"], name="idx_approval_requester"),
        ]

    def __str__(self):
        return f"{self.letter_number} {self.payer_name} ({self.get_status_display()})"

    @property
    def total_debt(self):
        return sum(int(r.get("بدهکار") or 0) for r in self._rows())

    @property
    def total_credit(self):
        return sum(int(r.get("بستانکار") or 0) for r in self._rows())

    def _rows(self):
        return (
            list(self.flight_data or [])
            + list(self.train_data or [])
            + list(self.hotel_data or [])
            + list(self.service_data or [])
        )


class FinalFile(models.Model):
    """Generated document stored twice: DB BLOB + disk (spec 3.11)."""

    request = models.ForeignKey(
        ApprovalRequest,
        on_delete=models.CASCADE,
        related_name="files",
        verbose_name="درخواست",
    )
    letter_number = models.CharField(max_length=50, verbose_name="شماره نامه")
    service_type = models.CharField(max_length=50, verbose_name="نوع خدمت")
    file_name = models.CharField(max_length=200, verbose_name="نام فایل")
    file_path = models.CharField(max_length=500, blank=True, default="", verbose_name="مسیر")
    file_data = models.BinaryField(null=True, blank=True, editable=False, verbose_name="محتوای فایل")
    created_at = models.DateTimeField(auto_now_add=True)
    last_accessed = models.DateTimeField(null=True, blank=True, verbose_name="آخرین دسترسی")
    is_deleted_from_disk = models.BooleanField(default=False, verbose_name="از دیسک حذف شده")
    purged_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="زمان پاک‌سازی",
        help_text="پس از ۲۴ ساعت محتوا پاک می‌شود و هنگام دانلود دوباره تولید می‌گردد.",
    )

    class Meta:
        verbose_name = "فایل نهایی"
        verbose_name_plural = "فایل‌های نهایی"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["letter_number"], name="idx_final_files_letter"),
            models.Index(fields=["request"], name="idx_final_files_request"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["request", "service_type", "file_name"],
                name="uniq_final_file_per_request",
            )
        ]

    def __str__(self):
        return self.file_name


class InvoiceItem(models.Model):
    """
    Detailed line item of an invoice / service (specifications).
    Stores flight routes/destinations, hotel names, passenger names, ticket numbers, etc.
    Enables rich BI querying: most frequent destinations, top hotels, frequent flyers.
    """
    invoice = models.ForeignKey(
        Invoice,
        on_delete=models.CASCADE,
        related_name="items",
        null=True,
        blank=True,
        verbose_name="صورت‌حساب",
    )
    approval_request = models.ForeignKey(
        ApprovalRequest,
        on_delete=models.SET_NULL,
        related_name="items",
        null=True,
        blank=True,
        verbose_name="درخواست صدور",
    )
    letter_number = models.CharField(max_length=50, db_index=True, verbose_name="شماره نامه")
    payer = models.CharField(max_length=100, db_index=True, verbose_name="شرکت / مشتری")
    payer_code = models.CharField(max_length=5, db_index=True, verbose_name="کد شرکت")
    service_type = models.CharField(max_length=50, db_index=True, verbose_name="نوع خدمت")

    # Core domain specifications
    passenger_name = models.CharField(max_length=150, blank=True, default="", db_index=True, verbose_name="نام مسافر")
    destination = models.CharField(max_length=150, blank=True, default="", db_index=True, verbose_name="مقصد / مسیر")
    hotel_name = models.CharField(max_length=150, blank=True, default="", db_index=True, verbose_name="نام هتل")
    ticket_number = models.CharField(max_length=50, blank=True, default="", verbose_name="شماره بلیت")
    room_type = models.CharField(max_length=50, blank=True, default="", verbose_name="نوع اتاق")
    contract_number = models.CharField(max_length=50, blank=True, default="", verbose_name="قرارداد")
    guest_count = models.IntegerField(default=1, verbose_name="تعداد نفرات")
    item_date = models.CharField(max_length=50, blank=True, default="", verbose_name="تاریخ خدمت / پرواز / اقامت")
    issue_date = models.DateField(null=True, blank=True, db_index=True, verbose_name="تاریخ صدور")
    description = models.CharField(max_length=500, blank=True, default="", verbose_name="توضیحات / شرح خدمت")

    # Financial fields
    debt_amount = models.BigIntegerField(default=0, verbose_name="مبلغ بدهکار (ریال)")
    credit_amount = models.BigIntegerField(default=0, verbose_name="مبلغ بستانکار (ریال)")
    amount = models.BigIntegerField(default=0, verbose_name="مبلغ خالص (ریال)")

    # Raw metadata
    raw_data = models.JSONField(default=dict, blank=True, verbose_name="داده خام سطر")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "قلم صورت‌حساب"
        verbose_name_plural = "اقلام صورت‌حساب (ریز پرواز، هتل و خدمات)"
        ordering = ["-issue_date", "-id"]
        indexes = [
            models.Index(fields=["destination"], name="idx_invitem_dest"),
            models.Index(fields=["hotel_name"], name="idx_invitem_hotel"),
            models.Index(fields=["passenger_name"], name="idx_invitem_passenger"),
            models.Index(fields=["service_type"], name="idx_invitem_service"),
            models.Index(fields=["payer_code"], name="idx_invitem_payer"),
        ]

    def __str__(self):
        detail = self.destination or self.hotel_name or self.description or self.service_type
        return f"{self.passenger_name} - {detail} ({self.letter_number})"


class ServiceCategory(models.Model):
    """Billable service categories (spec 3.12)."""

    parent = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="children",
        verbose_name="دسته مادر",
    )
    name = models.CharField(max_length=100, verbose_name="نام")
    code = models.CharField(max_length=20, unique=True, verbose_name="کد")
    is_active = models.BooleanField(default=True, verbose_name="فعال")
    display_order = models.IntegerField(default=0, verbose_name="ترتیب نمایش")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "دسته خدمت"
        verbose_name_plural = "دسته‌های خدمت"
        ordering = ["display_order", "name"]

    def __str__(self):
        return self.name


class InvoiceTemplate(models.Model):
    """Versioned HTML/CSS letter template; exactly one is active (spec 3.13)."""

    name = models.CharField(max_length=100, verbose_name="نام")
    description = models.CharField(max_length=500, blank=True, default="", verbose_name="توضیح")
    html_content = models.TextField(blank=True, default="", verbose_name="HTML")
    css_content = models.TextField(blank=True, default="", verbose_name="CSS")
    settings_json = models.JSONField(default=dict, blank=True, verbose_name="تنظیمات صفحه")
    is_active = models.BooleanField(default=True, verbose_name="فعال")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="invoice_templates",
        verbose_name="سازنده",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "قالب صورتحساب"
        verbose_name_plural = "قالب‌های صورتحساب"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name}{' (فعال)' if self.is_active else ''}"

    def save(self, *args, **kwargs):
        # Spec 3.13: exactly ONE active template at any time.
        if self.is_active:
            InvoiceTemplate.objects.exclude(pk=self.pk).update(is_active=False)
        super().save(*args, **kwargs)


class BillingAuditEntry(models.Model):
    """Who reversed or deleted a money row, and what that row held."""

    ACTION_REVERSED = "reversed"
    ACTION_DELETED = "deleted"
    ACTIONS = [(ACTION_REVERSED, "ابطال"), (ACTION_DELETED, "حذف")]

    entity = models.CharField(max_length=20, verbose_name="موجودیت")
    object_id = models.CharField(max_length=40, verbose_name="شناسه")
    object_label = models.CharField(max_length=200, blank=True, default="", verbose_name="عنوان")
    action = models.CharField(max_length=20, choices=ACTIONS, verbose_name="عملیات")
    reason = models.CharField(max_length=500, blank=True, default="", verbose_name="دلیل")
    snapshot = models.JSONField(default=dict, blank=True, verbose_name="تصویر رکورد")
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="billing_audit_entries",
        verbose_name="کاربر",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "ردپای ابطال و حذف"
        verbose_name_plural = "ردپای ابطال و حذف"
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["entity", "object_id"], name="idx_billing_audit_object")]

    def __str__(self):
        return f"{self.get_action_display()} {self.entity} #{self.object_id}"


class ReportDesign(models.Model):
    """One design per service for the generated invoice PDF ("گزارش‌ساز").

    Keys are ``general`` (fallback for all services), ``flight``, ``train``,
    ``hotel`` and ``service``. Each row has its own layout and rows-per-page.
    The JSON is validated by ``services.report_design.normalize_design`` before
    it is saved, so rendering never has to trust stored markup.
    """

    service_key = models.CharField(
        max_length=20,
        primary_key=True,
        default="general",
        choices=(
            ("general", "پیش‌فرض (همه خدمات)"),
            ("flight", "پرواز"),
            ("train", "قطار"),
            ("hotel", "هتل"),
            ("service", "خدمات"),
        ),
        verbose_name="نوع خدمت",
    )
    name = models.CharField(max_length=100, default="طراحی پیش‌فرض", verbose_name="نام")
    design_json = models.JSONField(default=dict, blank=True, verbose_name="طراحی")
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="report_designs",
        verbose_name="آخرین ویرایشگر",
    )
    updated_at = models.DateTimeField(auto_now=True, verbose_name="زمان ویرایش")

    class Meta:
        verbose_name = "گزارش‌ساز صورت‌حساب"
        verbose_name_plural = "گزارش‌ساز صورت‌حساب"

    def __str__(self):
        return f"{self.get_service_key_display()} — {self.name}"

    @classmethod
    def normalize_key(cls, service_key=None) -> str:
        from .services.report_design import normalize_service_key

        return normalize_service_key(service_key)

    @classmethod
    def load(cls, service_key: str = "general") -> "ReportDesign":
        from .services.report_design import default_design

        key = cls.normalize_key(service_key)
        obj, _created = cls.objects.get_or_create(
            pk=key, defaults={"design_json": default_design(service_key=key)}
        )
        return obj

    @classmethod
    def resolve(cls, service_key: str = "general"):
        """Row used for rendering: the service's own, else the general one."""
        key = cls.normalize_key(service_key)
        obj = cls.objects.filter(pk=key).first()
        if obj is None and key != "general":
            obj = cls.objects.filter(pk="general").first()
        return obj
