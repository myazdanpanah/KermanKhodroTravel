from __future__ import annotations

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import (
    ApprovalRequest,
    AvailableLetterNumber,
    CompanySettings,
    Credit,
    FinalFile,
    Invoice,
    InvoiceTemplate,
    LetterSequence,
    ManualDebt,
    Payer,
    Payment,
    ServiceCategory,
)


class PayerSerializer(serializers.ModelSerializer):
    parent_name = serializers.CharField(source="parent.name", read_only=True, default=None)
    children_count = serializers.SerializerMethodField()

    class Meta:
        model = Payer
        fields = [
            "code", "name", "parent", "parent_name", "children_count",
            "national_id", "economic_code", "registration_number", "address",
            "postal_code", "phone", "mobile", "email", "customer_type", "is_active",
        ]

    def get_children_count(self, obj) -> int:
        return obj.children.count()

    def validate_code(self, value: str) -> str:
        if not value.isdigit() or not (1 <= len(value) <= 5):
            raise serializers.ValidationError("کد شرکت باید ۱ تا ۵ رقم باشد.")
        return value

    def validate(self, attrs):
        # Spec 5.6: a company set as its own parent is silently nulled by the
        # model, so no validation error is raised here.
        if self.instance and "code" in attrs and attrs["code"] != self.instance.pk:
            raise serializers.ValidationError({"code": "کد شرکت قابل تغییر نیست."})
        return attrs


class InvoiceItemSerializer(serializers.ModelSerializer):
    class Meta:
        from .models import InvoiceItem
        model = InvoiceItem
        fields = [
            "id", "letter_number", "payer", "payer_code", "service_type",
            "passenger_name", "destination", "hotel_name", "ticket_number",
            "room_type", "contract_number", "guest_count", "item_date",
            "issue_date", "description", "debt_amount", "credit_amount", "amount",
        ]


class InvoiceSerializer(serializers.ModelSerializer):
    issue_date_jalali = serializers.SerializerMethodField()
    file_id = serializers.SerializerMethodField()
    pdf_file_id = serializers.SerializerMethodField()
    letter_file_id = serializers.SerializerMethodField()
    items_count = serializers.SerializerMethodField()
    items = serializers.SerializerMethodField()
    requester_name = serializers.SerializerMethodField()
    approved_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = [
            "id", "letter_number", "payer", "payer_code", "invoice_type",
            "amount", "issue_date", "issue_date_jalali", "period_range", "start_date", "end_date",
            "file_path", "created_at", "file_id",
            "pdf_file_id", "letter_file_id", "items_count", "items",
            "requester", "requester_name", "approved_by_name",
            "is_reversed", "reversed_at", "reversal_reason",
            "payment_reminder_at", "payment_reminder_sent",
        ]
        read_only_fields = [
            "id", "created_at", "issue_date_jalali", "period_range", "start_date", "end_date", "file_id",
            "pdf_file_id", "letter_file_id", "items_count", "items",
            "requester", "requester_name", "approved_by_name",
            "is_reversed", "reversed_at", "reversal_reason",
            "payment_reminder_at", "payment_reminder_sent",
        ]

    def _approval(self, obj: Invoice):
        """The row's approval request, from the list view's prefetched map when
        it gave one (otherwise a single-row lookup, as for a detail request)."""
        approval_map = self.context.get("approval_map")
        if approval_map is not None:
            return approval_map.get(obj.letter_number)
        return (
            ApprovalRequest.objects.filter(letter_number=obj.letter_number)
            .select_related("requester", "approved_by")
            .first()
        )

    def get_requester_name(self, obj: Invoice) -> str:
        if obj.requester_id:
            return obj.requester.get_full_name() or obj.requester.username
        req = self._approval(obj)
        if req:
            if req.requester_name:
                return req.requester_name
            if req.requester_id:
                return req.requester.get_full_name() or req.requester.username
        return ""

    def get_approved_by_name(self, obj: Invoice) -> str:
        req = self._approval(obj)
        if req and req.approved_by:
            return req.approved_by.get_full_name() or req.approved_by.username
        return ""

    def to_representation(self, instance):
        from .services.normalize import normalize_bilit

        return normalize_bilit(super().to_representation(instance))

    def get_file_id(self, obj):
        file_map = self.context.get("file_map")
        if file_map is not None:
            return file_map.get(obj.letter_number)
        from .models import FinalFile

        match = FinalFile.objects.filter(letter_number=obj.letter_number).order_by("-id").first()
        return match.id if match else None

    def get_pdf_file_id(self, obj):
        pdf_map = self.context.get("pdf_map")
        if pdf_map is not None:
            return pdf_map.get(obj.letter_number)
        from .models import FinalFile

        match = FinalFile.objects.filter(letter_number=obj.letter_number, file_name__endswith=".pdf").order_by("-id").first()
        return match.id if match else None

    def get_letter_file_id(self, obj):
        letter_map = self.context.get("letter_map")
        if letter_map is not None:
            return letter_map.get(obj.letter_number)
        from .models import FinalFile

        match = FinalFile.objects.filter(letter_number=obj.letter_number, file_name__endswith=".docx").order_by("-id").first()
        return match.id if match else None

    def get_items_count(self, obj):
        counts_map = self.context.get("items_count_map")
        if counts_map is not None:
            return counts_map.get(obj.id, 0)
        return obj.items.count()

    def get_items(self, obj):
        if not self.context.get("include_items", False):
            return []
        from .models import InvoiceItem
        items = InvoiceItem.objects.filter(letter_number=obj.letter_number).order_by("id")
        return InvoiceItemSerializer(items, many=True).data

    def get_issue_date_jalali(self, obj) -> str:
        from .services.normalize import gregorian_to_persian

        return gregorian_to_persian(obj.issue_date)


class InvoiceListSerializer(serializers.ModelSerializer):
    """The ledger table's own shape: only the columns it draws.

    The full ``InvoiceSerializer`` (items, file ids, requester/approver names)
    stays on the detail endpoint; sending it 398 times per page was ~250 KB of
    mostly unread fields.
    """

    issue_date_jalali = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = [
            "id",
            "letter_number",
            "payer",
            "payer_code",
            "invoice_type",
            "amount",
            "issue_date_jalali",
            "period_range",
        ]

    def get_issue_date_jalali(self, obj: Invoice) -> str:
        from .services.normalize import gregorian_to_persian

        return gregorian_to_persian(obj.issue_date)


class PaymentSerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField()
    payment_date_jalali = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id", "payment_code", "payer_code", "payer_name", "payment_date", "payment_date_jalali",
            "amount", "tracking_number", "description", "created_at", "created_by_name",
        ]
        read_only_fields = ["id", "created_at", "created_by_name", "payment_date_jalali"]

    def get_payment_date_jalali(self, obj: Payment) -> str:
        from .services.normalize import gregorian_to_persian

        return gregorian_to_persian(obj.payment_date) if obj.payment_date else ""

    def get_created_by_name(self, obj: Payment) -> str:
        return obj.created_by.username if obj.created_by_id else ""
        extra_kwargs = {"payer_code": {"required": False}, "payer_name": {"required": False}}

    def validate_amount(self, value: int) -> int:
        if value <= 0:
            raise serializers.ValidationError("مبلغ پرداخت باید بزرگ‌تر از صفر باشد.")
        return value

    def validate(self, attrs):
        code = attrs.get("payer_code") or (self.instance.payer_code if self.instance else "")
        payer = Payer.objects.filter(code=code).first()
        if payer is None:
            raise serializers.ValidationError({"payer_code": "شرکت با این کد یافت نشد."})
        attrs.setdefault("payer_name", payer.name)
        return attrs


class ManualDebtSerializer(serializers.ModelSerializer):
    class Meta:
        model = ManualDebt
        fields = ["id", "payer_code", "description", "amount", "date", "notes", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_amount(self, value: int) -> int:
        if value <= 0:
            raise serializers.ValidationError("مبلغ باید بزرگ‌تر از صفر باشد.")
        return value

    def validate_payer_code(self, value: str) -> str:
        if not Payer.objects.filter(code=value).exists():
            raise serializers.ValidationError("شرکت با این کد یافت نشد.")
        return value


class CreditSerializer(ManualDebtSerializer):
    class Meta(ManualDebtSerializer.Meta):
        model = Credit
        fields = ["id", "payer_code", "amount", "credit_date", "description", "invoice_number", "created_at"]
        read_only_fields = ["id", "created_at"]


class FinalFileSerializer(serializers.ModelSerializer):
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = FinalFile
        fields = ["id", "service_type", "letter_number", "file_name", "file_path", "download_url", "created_at"]
        read_only_fields = fields

    def get_download_url(self, obj) -> str:
        return f"/api/v1/billing/files/{obj.id}/download"


class ApprovalRequestSerializer(serializers.ModelSerializer):
    files = serializers.SerializerMethodField()
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    requester_username = serializers.CharField(source="requester.username", read_only=True)

    class Meta:
        model = ApprovalRequest
        fields = [
            "id", "requester", "requester_username", "requester_name", "payer_code", "payer_name",
            "service_type", "letter_number", "letter_date", "start_day", "end_day", "month", "year",
            "period_range", "service_data", "flight_data", "train_data", "hotel_data", "reserved_numbers",
            "service_letters", "service_category",
            "status", "status_display", "rejection_reason", "approved_by", "approved_at",
            "generation_completed_at", "generation_error", "payment_reminder_at", "created_at", "files",
        ]
        read_only_fields = [
            "id", "requester", "requester_username", "requester_name", "status", "rejection_reason",
            "approved_by", "approved_at", "generation_completed_at", "generation_error",
            "created_at", "reserved_numbers", "service_letters",
        ]

    def get_files(self, obj):
        files = obj.files.exclude(file_name__istartswith="invoice_")
        return FinalFileSerializer(files, many=True).data

    def validate_payer_code(self, value: str) -> str:
        if not Payer.objects.filter(code=value).exists():
            raise serializers.ValidationError("شرکت با این کد یافت نشد.")
        return value

    def validate(self, attrs):
        start = attrs.get("start_day")
        end = attrs.get("end_day")
        if start is not None and end is not None and start > end:
            raise serializers.ValidationError({"start_day": "روز شروع نمی‌تواند بعد از روز پایان باشد."})
        blocks = [
            attrs.get("service_data"),
            attrs.get("flight_data"),
            attrs.get("train_data"),
            attrs.get("hotel_data"),
        ]
        if not any(blocks):
            raise serializers.ValidationError({"service_data": "هیچ ردیفی برای صدور وجود ندارد."})
        return attrs


class ServiceCategorySerializer(serializers.ModelSerializer):
    # Codes are technical keys: the UI only asks for the service name.
    code = serializers.CharField(max_length=20, required=False, allow_blank=True)

    class Meta:
        model = ServiceCategory
        fields = ["id", "parent", "name", "code", "is_active", "display_order", "created_at"]
        read_only_fields = ["id", "created_at"]

    def create(self, validated_data):
        if not str(validated_data.get("code") or "").strip():
            base = f"SVC{ServiceCategory.objects.count() + 1}"
            code, suffix = base, 1
            while ServiceCategory.objects.filter(code=code).exists():
                suffix += 1
                code = f"{base}{suffix}"
            validated_data["code"] = code
        return super().create(validated_data)


class CompanySettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = CompanySettings
        exclude = ["id"]

    def to_representation(self, instance):
        from apps.core.media import signed_media_url

        data = super().to_representation(instance)
        for field in ("logo", "signature", "stamp", "letterhead"):
            data[f"{field}_url"] = signed_media_url(getattr(instance, f"{field}_path", ""))
        return data


class InvoiceTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = InvoiceTemplate
        fields = [
            "id", "name", "description", "html_content", "css_content",
            "settings_json", "is_active", "created_by", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "created_by", "created_at", "updated_at"]


class LetterSequenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = LetterSequence
        fields = ["payer_code", "year", "last_number"]


class AvailableLetterNumberSerializer(serializers.ModelSerializer):
    class Meta:
        model = AvailableLetterNumber
        fields = ["payer_code", "year", "number"]
