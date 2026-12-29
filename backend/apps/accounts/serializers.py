from rest_framework import serializers
from django.contrib.auth import get_user_model
from .models import Company, Division, Team, CustomRole, MODULE_CHOICES, ALL_MODULE_IDS

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source='company.name', read_only=True, default=None)
    division_name = serializers.CharField(source='division.name', read_only=True, default=None)
    team_name = serializers.CharField(source='team.name', read_only=True, default=None)
    reports_to_name = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()
    accessible_modules = serializers.SerializerMethodField()
    # Billing permission flags (KKTCOIG spec §6.1) so the UI can hide actions.
    permissions = serializers.SerializerMethodField()
    # Raw stored flags (not role-expanded) for the per-user permission editor.
    permission_flags = serializers.SerializerMethodField()
    role = serializers.CharField(max_length=50, required=False)
    totp_enabled = serializers.BooleanField(read_only=True)
    # Only an admin (user_detail_view) may deactivate an account.
    is_active = serializers.BooleanField(read_only=True)

    def validate_phone(self, value):
        """Store one canonical Iranian number instead of any 20-char string."""
        raw = str(value or "").strip()
        if not raw:
            return ""
        digits = "".join(
            ch
            for ch in raw.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
            if ch.isdigit()
        )
        if digits.startswith("0098"):
            digits = digits[4:]
        elif digits.startswith("98") and len(digits) == 12:
            digits = digits[2:]
        elif digits.startswith("0"):
            digits = digits[1:]
        if len(digits) == 10:
            return f"0{digits}"
        raise serializers.ValidationError(
            "شمارهٔ موبایل باید به شکل ۰۹۱۲۱۲۳۴۵۶۷ باشد."
        )

    def validate_role(self, value):
        val = (value or "").strip()
        if not val:
            return "sales"
        builtin = {c[0] for c in User.ROLE_CHOICES}
        if val in builtin or CustomRole.objects.filter(value=val, is_active=True).exists():
            return val
        raise serializers.ValidationError("نقش انتخاب‌شده معتبر نیست.")

    class Meta:
        model = User
        fields = [
            "id", "username", "email", "first_name", "last_name", "phone",
            "role", "department", "is_active", "is_staff", "is_superuser", "avatar", "avatar_url",
            "company", "company_name",
            "division", "division_name",
            "team", "team_name",
            "reports_to", "reports_to_name",
            "accessible_modules",
            "permissions",
            "permission_flags",
            # Writable per-feature flags (spec §6.1) for the user editor.
            "can_view", "can_pay", "can_issue", "can_manage_users",
            "can_manage_settings", "can_delete_history", "can_delete_payment",
            "can_export", "can_manage_companies", "can_view_management",
            "can_submit", "can_approve",
            "can_edit_template", "can_manage_circulars",
            "can_view_operational_docs", "can_manage_operational_docs",
            "is_office_manager",
            "can_crm_view", "can_crm_edit", "can_crm_delete",
            "can_crm_close", "can_crm_convert",
            "totp_enabled",
        ]
        read_only_fields = ["id"]

    def get_avatar_url(self, obj):
        from apps.core.media import file_field_url

        return file_field_url(obj.avatar)

    def get_reports_to_name(self, obj):
        if obj.reports_to:
            return f"{obj.reports_to.first_name} {obj.reports_to.last_name}".strip() or obj.reports_to.username
        return None

    def get_permissions(self, obj):
        from apps.billing.permissions import permissions_payload

        return permissions_payload(obj)

    def get_permission_flags(self, obj):
        from apps.billing.permissions import PERMISSION_FLAGS

        return {flag: bool(getattr(obj, flag, False)) for flag in PERMISSION_FLAGS}

    def get_accessible_modules(self, obj):
        """Return the list of module slugs this user can access based on company entitlement and user role/permissions."""
        is_sysadmin = bool(getattr(obj, "is_superuser", False) or obj.role == "admin")
        if is_sysadmin:
            # The organization's subscription still decides which business
            # modules exist: switching HR off in Settings must hide it from the
            # system administrator too. Only the system tools are the
            # administrator's own and stay outside that list.
            if not obj.company:
                return ALL_MODULE_IDS
            modules = list(obj.company.enabled_modules or [])
            for tool in ("settings", "db_manager"):
                if tool in ALL_MODULE_IDS and tool not in modules:
                    modules.append(tool)
            return modules

        if not obj.company:
            raw_modules = [m for m in ("bi_dashboard", "finance", "crm", "office", "orbit") if m in ALL_MODULE_IDS]
        else:
            raw_modules = list(obj.company.enabled_modules or [])

        # System Settings and DB Manager are strictly for System Administrator
        enabled = [m for m in raw_modules if m not in ("settings", "db_manager")]

        # CEO and Deputy have access to all company-enabled business modules
        if obj.role in ("ceo", "deputy"):
            return enabled

        # Shareholders and Chairman of Board have access to BI Dashboards + Orbit Messenger + Office Correspondence
        if obj.role in ("shareholder", "chairman"):
            allowed_sh = [m for m in enabled if m in ("bi_dashboard", "bi", "orbit", "messaging", "datasets", "office", "training")]
            for req in ("bi_dashboard", "orbit", "datasets", "office"):
                if req not in allowed_sh:
                    allowed_sh.append(req)
            return allowed_sh

        # Per-module role and permission gating for other staff/users
        filtered = []
        for m in enabled:
            if m in ("finance", "billing"):
                if obj.role == "finance" or getattr(obj, "can_view", False):
                    filtered.append(m)
            elif m == "crm":
                if obj.role == "sales" or getattr(obj, "department", "") == "sales" or getattr(obj, "can_crm_view", False):
                    filtered.append(m)
            elif m in ("bi_dashboard", "bi"):
                # BI is accessible to management, finance, sales, or users with view permission
                if (
                    obj.role in ("finance", "sales")
                    or getattr(obj, "can_view", False)
                    or getattr(obj, "can_view_management", False)
                ):
                    filtered.append(m)
            else:
                # Other modules (e.g., office, orbit) are accessible to all company members when enabled
                filtered.append(m)

        return filtered


class CompanySerializer(serializers.ModelSerializer):
    division_count = serializers.SerializerMethodField()
    employee_count = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Company
        fields = [
            "id", "name", "description", "is_active",
            "enabled_modules", "logo", "logo_url",
            "primary_color", "accent_color",
            "division_count", "employee_count", "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_logo_url(self, obj):
        from apps.core.media import PUBLIC_MEDIA_URL_MAX_AGE, file_field_url

        return file_field_url(obj.logo, max_age=PUBLIC_MEDIA_URL_MAX_AGE)

    def get_division_count(self, obj):
        return obj.divisions.count()

    def get_employee_count(self, obj):
        return obj.employees.count()


class CompanyModulesSerializer(serializers.ModelSerializer):
    """Lightweight serializer for the modules-only update endpoint."""
    all_modules = serializers.SerializerMethodField()

    class Meta:
        model = Company
        fields = ["id", "enabled_modules", "all_modules"]
        read_only_fields = ["id"]

    def get_all_modules(self, obj):
        return [{"id": m[0], "label": m[1]} for m in MODULE_CHOICES]


class CompanyBrandingSerializer(serializers.ModelSerializer):
    """Company logo + brand colors — the single source for system-wide branding."""
    logo_url = serializers.SerializerMethodField()
    launcher_hero_url = serializers.SerializerMethodField()
    login_background_url = serializers.SerializerMethodField()

    class Meta:
        model = Company
        fields = [
            "id", "name", "logo", "logo_url", "primary_color", "accent_color",
            "launcher_hero", "launcher_hero_url", "login_background", "login_background_url",
            "launcher_user_reorder",
        ]
        extra_kwargs = {
            "logo": {"required": False},
            "launcher_hero": {"required": False},
            "login_background": {"required": False},
        }

    def get_logo_url(self, obj):
        from apps.core.media import PUBLIC_MEDIA_URL_MAX_AGE, file_field_url

        return file_field_url(obj.logo, max_age=PUBLIC_MEDIA_URL_MAX_AGE)

    def get_launcher_hero_url(self, obj):
        from apps.core.media import PUBLIC_MEDIA_URL_MAX_AGE, file_field_url

        return file_field_url(obj.launcher_hero, max_age=PUBLIC_MEDIA_URL_MAX_AGE)

    def get_login_background_url(self, obj):
        from apps.core.media import PUBLIC_MEDIA_URL_MAX_AGE, file_field_url

        return file_field_url(obj.login_background, max_age=PUBLIC_MEDIA_URL_MAX_AGE)

    def validate_primary_color(self, value):
        return self._validate_hex(value)

    def validate_accent_color(self, value):
        return self._validate_hex(value)

    @staticmethod
    def _validate_hex(value):
        value = (value or "").strip()
        if len(value) != 7 or not value.startswith("#"):
            raise serializers.ValidationError("Use a #RRGGBB hex color.")
        try:
            int(value[1:], 16)
        except ValueError:
            raise serializers.ValidationError("Use a #RRGGBB hex color.")
        return value.upper()


class DivisionSerializer(serializers.ModelSerializer):
    manager_name = serializers.SerializerMethodField()
    team_count = serializers.SerializerMethodField()
    employee_count = serializers.SerializerMethodField()

    class Meta:
        model = Division
        fields = [
            "id", "company", "name", "description",
            "manager", "manager_name", "parent",
            "is_active", "team_count", "employee_count", "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_manager_name(self, obj):
        if obj.manager:
            return f"{obj.manager.first_name} {obj.manager.last_name}".strip() or obj.manager.username
        return None

    def get_team_count(self, obj):
        return obj.teams.count()

    def get_employee_count(self, obj):
        return obj.employees.count()


class TeamSerializer(serializers.ModelSerializer):
    manager_name = serializers.SerializerMethodField()
    member_count = serializers.SerializerMethodField()
    division_name = serializers.CharField(source='division.name', read_only=True)
    company_name = serializers.CharField(source='division.company.name', read_only=True)

    class Meta:
        model = Team
        fields = [
            "id", "division", "name", "description",
            "manager", "manager_name",
            "is_active", "member_count",
            "division_name", "company_name", "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def get_manager_name(self, obj):
        if obj.manager:
            return f"{obj.manager.first_name} {obj.manager.last_name}".strip() or obj.manager.username
        return None

    def get_member_count(self, obj):
        return obj.members.count()


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    role = serializers.CharField(max_length=50, required=False, default="sales")

    class Meta:
        model = User
        fields = ["username", "email", "password", "first_name", "last_name", "role", "department", "company", "division", "team", "reports_to"]

    def validate_role(self, value):
        val = (value or "").strip() or "sales"
        builtin = {c[0] for c in User.ROLE_CHOICES}
        if val in builtin or CustomRole.objects.filter(value=val, is_active=True).exists():
            return val
        raise serializers.ValidationError("نقش انتخاب‌شده معتبر نیست.")

    def create(self, validated_data):
        user = User.objects.create_user(**validated_data)
        return user


class CustomRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomRole
        fields = ['id', 'value', 'label', 'color', 'is_active', 'created_at']
        read_only_fields = ['id', 'created_at']


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)
