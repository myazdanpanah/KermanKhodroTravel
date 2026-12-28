from rest_framework import status, permissions
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.response import Response
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.db import models
from django.utils import timezone
from .authentication import JWTAuthentication
from .throttling import LoginRateThrottle
from .serializers import (
    LoginSerializer, RegisterSerializer, UserSerializer,
    CompanySerializer, CompanyModulesSerializer, CompanyBrandingSerializer,
    DivisionSerializer, TeamSerializer, CustomRoleSerializer,
)
from .models import Company, CompanyFont, Division, Team, CustomRole, MODULE_CHOICES, ALL_MODULE_IDS

User = get_user_model()


def _is_admin_or_ceo(user):
    if not user or not getattr(user, "is_authenticated", False):
        return False
    return user.role in ("admin", "ceo") or user.is_staff or getattr(user, "is_superuser", False) or getattr(user, "can_manage_users", False)


def _is_system_admin(user):
    """True exclusively for the main system administrator (role 'admin' or superuser)."""
    if not user or not getattr(user, "is_authenticated", False):
        return False
    return user.role == "admin" or getattr(user, "is_superuser", False)


LOGIN_MAX_FAILURES = 10
LOGIN_FAILURE_WINDOW = 15 * 60


def _login_fail_key(username):
    return f"nx:login-fail:{str(username or '').strip().lower()}"


def _too_many_failures(username):
    from django.core.cache import cache

    try:
        return int(cache.get(_login_fail_key(username)) or 0) >= LOGIN_MAX_FAILURES
    except Exception:
        return False


def _record_login_failure(username):
    from django.core.cache import cache

    key = _login_fail_key(username)
    try:
        cache.set(key, int(cache.get(key) or 0) + 1, LOGIN_FAILURE_WINDOW)
    except Exception:
        pass


def _clear_login_failures(username):
    from django.core.cache import cache

    try:
        cache.delete(_login_fail_key(username))
    except Exception:
        pass


def _match_totp_counter(secret, code):
    """Return the 30-second step that *code* belongs to, or None."""
    import time

    import pyotp

    digits = "".join(ch for ch in str(code or "") if ch.isdigit())
    if not secret or len(digits) != 6:
        return None
    totp = pyotp.TOTP(secret)
    step = totp.interval or 30
    current = int(time.time()) // step
    for counter in (current - 1, current, current + 1):
        if totp.at(counter * step) == digits:
            return counter
    return None


def _verify_totp(user, code):
    """Verify a TOTP code against the active secret and burn it once used."""
    counter = _match_totp_counter(getattr(user, "totp_secret", ""), code)
    if counter is None:
        return False
    if counter <= int(getattr(user, "totp_last_used_step", 0) or 0):
        # Same code (or an older window) used again: replay.
        return False
    user.totp_last_used_step = counter
    user.save(update_fields=["totp_last_used_step"])
    return True


def _auth_response(user):
    token = JWTAuthentication.generate_token(user)
    return {
        "token": token,
        "access": token,
        "refresh": JWTAuthentication.generate_refresh_token(user),
        "expires_in": settings.JWT_EXPIRATION_HOURS * 3600,
        "user": UserSerializer(user).data,
    }


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes([LoginRateThrottle])
def login_view(request):
    """Authenticate user and return a 6-hour access token plus a refresh token."""
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    username = serializer.validated_data["username"]
    password = serializer.validated_data["password"]

    # Lock the account for a while after repeated failures, regardless of IP.
    if _too_many_failures(username):
        return Response(
            {"error": "تعداد تلاش‌های ناموفق زیاد است. ۱۵ دقیقه دیگر دوباره تلاش کنید."},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    user = authenticate(username=username, password=password)

    if user is None:
        _record_login_failure(username)
        return Response(
            {"error": "Invalid credentials"},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    # Two-factor sign-in: the password is correct, now ask for the app code.
    if user.totp_enabled:
        code = str(request.data.get("totp_code") or "").strip()
        if not code:
            return Response({"mfa_required": True})
        if not _verify_totp(user, code):
            _record_login_failure(username)
            return Response(
                {"mfa_required": True, "error": "کد تأیید دو مرحله‌ای نادرست است."},
                status=status.HTTP_400_BAD_REQUEST,
            )

    _clear_login_failures(username)
    return Response(_auth_response(user))


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes([LoginRateThrottle])
def refresh_view(request):
    """Exchange a valid refresh token for a new 6-hour access token."""
    import jwt as pyjwt

    raw = request.data.get("refresh") or request.data.get("refresh_token") or ""
    if not raw:
        return Response({"error": "Refresh token is required."}, status=status.HTTP_400_BAD_REQUEST)
    try:
        payload = pyjwt.decode(raw, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except pyjwt.ExpiredSignatureError:
        return Response({"error": "Refresh token has expired."}, status=status.HTTP_401_UNAUTHORIZED)
    except pyjwt.InvalidTokenError:
        return Response({"error": "Invalid refresh token."}, status=status.HTTP_401_UNAUTHORIZED)

    if payload.get("type") != "refresh":
        return Response({"error": "Invalid refresh token."}, status=status.HTTP_401_UNAUTHORIZED)

    user = User.objects.filter(id=payload.get("user_id"), is_active=True).first()
    if user is None:
        return Response({"error": "User not found."}, status=status.HTTP_401_UNAUTHORIZED)
    if int(payload.get("tv", 0)) != int(getattr(user, "token_version", 0) or 0):
        return Response({"error": "Refresh token has been revoked."}, status=status.HTTP_401_UNAUTHORIZED)

    token = JWTAuthentication.generate_token(user)
    return Response({
        "token": token,
        "access": token,
        "refresh": raw,
        "expires_in": settings.JWT_EXPIRATION_HOURS * 3600,
        "user": UserSerializer(user).data,
    })


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def register_view(request):
    """Public self-registration is closed. Administrators create accounts."""
    return Response(
        {"error": "ثبت‌نام عمومی بسته است. حساب کاربری را مدیر سامانه ایجاد می‌کند."},
        status=status.HTTP_403_FORBIDDEN,
    )


# ---- Two-factor sign-in (Google Authenticator / TOTP) ----

@api_view(["POST"])
def totp_setup_view(request):
    """Create a new TOTP secret and return the QR image for the authenticator app.

    When 2FA is already on (changing the phone/app), the current code is
    required. The old secret stays active until the new code is confirmed.
    """
    import pyotp

    if request.user.totp_enabled:
        current_code = str(request.data.get("code") or "").strip()
        if not _verify_totp(request.user, current_code):
            return Response(
                {"error": "ابتدا کد ۶ رقمی دستگاه فعلی را درست وارد کنید."},
                status=status.HTTP_400_BAD_REQUEST,
            )

    secret = pyotp.random_base32()
    request.user.totp_pending_secret = secret
    request.user.save(update_fields=["totp_pending_secret"])

    uri = pyotp.TOTP(secret).provisioning_uri(name=request.user.username, issuer_name="KermanKhodroTravel")
    return Response({"secret": secret, "otpauth_url": uri, "qr_data_url": _qr_data_url(uri)})


_AUTHENTICATOR_IOS_URL = "https://apps.apple.com/app/google-authenticator/id388497605"
_AUTHENTICATOR_ANDROID_URL = "https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2"


def _qr_data_url(text: str) -> str:
    """Return a PNG QR code for text as a data URL."""
    import base64
    import io

    import qrcode

    buf = io.BytesIO()
    qrcode.make(text).save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def totp_app_links_view(request):
    """Download links and QR codes for the Google Authenticator app."""
    return Response(
        {
            "ios": {
                "label": "App Store",
                "url": _AUTHENTICATOR_IOS_URL,
                "qr_data_url": _qr_data_url(_AUTHENTICATOR_IOS_URL),
            },
            "android": {
                "label": "Google Play",
                "url": _AUTHENTICATOR_ANDROID_URL,
                "qr_data_url": _qr_data_url(_AUTHENTICATOR_ANDROID_URL),
            },
        }
    )


@api_view(["POST"])
def totp_enable_view(request):
    """Confirm a 6-digit code from the app and turn on (or move) two-factor sign-in."""
    pending = request.user.totp_pending_secret or ""
    if not pending:
        return Response(
            {"error": "ابتدا درخواست راه‌اندازی را بفرستید."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    counter = _match_totp_counter(pending, request.data.get("code"))
    if counter is None:
        return Response({"error": "کد تأیید نادرست است."}, status=status.HTTP_400_BAD_REQUEST)
    request.user.totp_secret = pending
    request.user.totp_pending_secret = ""
    request.user.totp_last_used_step = counter
    request.user.totp_enabled = True
    request.user.totp_confirmed_at = timezone.now()
    request.user.save(
        update_fields=[
            "totp_secret", "totp_pending_secret", "totp_last_used_step",
            "totp_enabled", "totp_confirmed_at",
        ]
    )
    return Response({"ok": True, "user": UserSerializer(request.user).data})


@api_view(["POST"])
def totp_disable_view(request):
    """Turn off two-factor sign-in after checking the password and a code."""
    password = str(request.data.get("password") or "")
    code = str(request.data.get("code") or "").strip()
    if not request.user.check_password(password):
        return Response({"error": "رمز عبور نادرست است."}, status=status.HTTP_400_BAD_REQUEST)
    if not _verify_totp(request.user, code):
        return Response({"error": "کد تأیید نادرست است."}, status=status.HTTP_400_BAD_REQUEST)
    request.user.totp_enabled = False
    request.user.totp_secret = ""
    request.user.totp_pending_secret = ""
    request.user.totp_confirmed_at = None
    request.user.save(
        update_fields=["totp_enabled", "totp_secret", "totp_pending_secret", "totp_confirmed_at"]
    )
    return Response({"ok": True, "user": UserSerializer(request.user).data})


@api_view(["GET"])
def profile_view(request):
    """Get current user profile."""
    return Response(UserSerializer(request.user).data)


@api_view(["PUT", "PATCH"])
def profile_update_view(request):
    """Update the current user: name, email, avatar and/or password."""
    payload = request.data.copy()
    password = str(payload.pop("password", "") or "")
    current_password = str(payload.pop("current_password", "") or "")

    if password and current_password and not request.user.check_password(current_password):
        return Response(
            {"current_password": ["رمز عبور فعلی درست نیست."]}, status=status.HTTP_400_BAD_REQUEST
        )

    serializer = UserSerializer(request.user, data=payload, partial=True)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()

    if password:
        if len(password) < 8:
            return Response(
                {"password": ["رمز عبور باید حداقل ۸ کاراکتر باشد."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(password)
        # Changing the password kills every access and refresh token made before it.
        user.token_version = (user.token_version or 0) + 1
        user.save(update_fields=["password", "token_version"])

    return Response(UserSerializer(user).data)


# ---- User Management (admin/CEO only) ----

@api_view(["GET", "POST"])
def users_list_create_view(request):
    """List all users or create a new user (admin/CEO only)."""
    if not _is_admin_or_ceo(request.user):
        return Response(
            {"error": "Permission denied"},
            status=status.HTTP_403_FORBIDDEN,
        )

    if request.method == "GET":
        users = User.objects.all().order_by("-date_joined")
        return Response(UserSerializer(users, many=True).data)

    elif request.method == "POST":
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        # Ensure new users belong to a company so messaging & ERP scoping work out of the box.
        if user.company_id is None:
            user.company = getattr(request.user, "company", None) or Company.objects.first()

        # Optional permission matrix supplied with the new user.
        nested = request.data.get("permissions")
        if isinstance(nested, dict):
            from apps.billing.permissions import PERMISSION_FLAGS
            for flag in PERMISSION_FLAGS:
                if flag in nested:
                    setattr(user, flag, bool(nested[flag]))
        user.save()
        return Response(
            UserSerializer(user).data,
            status=status.HTTP_201_CREATED,
        )


@api_view(["GET", "PUT", "PATCH", "DELETE"])
def user_detail_view(request, pk):
    """Retrieve, update, or delete a user (admin/CEO only)."""
    if not _is_admin_or_ceo(request.user):
        return Response(
            {"error": "Permission denied"},
            status=status.HTTP_403_FORBIDDEN,
        )

    try:
        user = User.objects.get(pk=pk)
    except User.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(UserSerializer(user).data)

    elif request.method in ("PUT", "PATCH"):
        # Enforce role hierarchy: can only assign roles at or below your level
        ROLE_HIERARCHY = {"shareholder": 1, "chairman": 1, "sales": 1, "finance": 2, "deputy": 3, "admin": 4, "ceo": 4}
        requested_role = request.data.get("role")
        if requested_role and requested_role in ROLE_HIERARCHY:
            caller_level = ROLE_HIERARCHY.get(request.user.role, 0)
            target_level = ROLE_HIERARCHY.get(requested_role, 0)
            if target_level > caller_level and not (request.user.is_staff or getattr(request.user, "is_superuser", False)):
                return Response(
                    {"error": "Cannot assign a role higher than your own"},
                    status=status.HTTP_403_FORBIDDEN,
                )

        # Use serializer for proper FK validation and error reporting
        serializer = UserSerializer(user, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        old_division = user.division_id
        old_team = user.team_id
        was_active = user.is_active

        # Extract only mutable fields (skip read-only computed fields)
        from apps.billing.permissions import PERMISSION_FLAGS
        allowed_fields = [
            "username", "email", "first_name", "last_name", "role", "department",
            "company", "division", "team", "reports_to",
        ]
        allowed_fields += list(PERMISSION_FLAGS)
        for field in allowed_fields:
            if field in serializer.validated_data:
                setattr(user, field, serializer.validated_data[field])

        # is_active is read-only in the serializer, so an admin toggles it here.
        if "is_active" in request.data:
            raw_active = request.data.get("is_active")
            if isinstance(raw_active, str):
                user.is_active = raw_active.strip().lower() in ("1", "true", "yes", "on")
            else:
                user.is_active = bool(raw_active)

        # Optional password reset by an admin/CEO. UserSerializer has no password
        # field, so handle it explicitly instead of silently ignoring it.
        new_password = request.data.get("password")
        if new_password:
            if len(str(new_password)) < 8:
                return Response(
                    {"password": ["Password must be at least 8 characters."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            user.set_password(str(new_password))
            user.token_version = (user.token_version or 0) + 1

        # Deactivating an account also revokes tokens it made before.
        if was_active and not user.is_active:
            user.token_version = (user.token_version or 0) + 1

        # Nested `permissions: {flag: bool}` from the user editor.
        nested = request.data.get("permissions")
        if isinstance(nested, dict):
            for flag in PERMISSION_FLAGS:
                if flag in nested:
                    setattr(user, flag, bool(nested[flag]))

        user.save()

        # Auto-assignment: when a user is added to a division or team,
        # check if that org unit has existing dashboard assignments and
        # replicate them for the new user.
        new_division = user.division_id
        new_team = user.team_id
        try:
            if (new_division and new_division != old_division) or (new_team and new_team != old_team):
                from apps.dashboards.models import DashboardAssignment
                existing_assignments = DashboardAssignment.objects.filter(
                    is_active=True,
                ).filter(
                    models.Q(assigned_to__division_id=new_division) | models.Q(assigned_to__team_id=new_team)
                ).values_list('dashboard_id', 'data_filters', 'visible_pages').distinct()
                assigned_dash_ids = set()
                for dash_id, d_filters, v_pages in existing_assignments:
                    if dash_id not in assigned_dash_ids:
                        DashboardAssignment.objects.get_or_create(
                            dashboard_id=dash_id,
                            assigned_to=user,
                            defaults={
                                "assigned_by": request.user,
                                "data_filters": d_filters or [],
                                "visible_pages": v_pages or [],
                                "notes": f"خودکار: اضافه شده به ساختار سازمانی",
                                "is_active": True,
                            },
                        )
                        assigned_dash_ids.add(dash_id)
        except Exception:
            # Auto-assignment is best-effort; don't fail the user update if it errors
            pass

        return Response(UserSerializer(user).data)

    elif request.method == "DELETE":
        # Prevent self-deletion
        if user.id == request.user.id:
            return Response(
                {"error": "Cannot delete yourself"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---- Organization Management (Company → Division → Team) ----

@api_view(["GET", "POST"])
def company_list_create(request):
    """List all companies or create a new one (admin/CEO only)."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

    if request.method == "GET":
        companies = Company.objects.all()
        return Response(CompanySerializer(companies, many=True).data)
    elif request.method == "POST":
        serializer = CompanySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(["GET", "PUT", "DELETE"])
def company_detail(request, pk):
    """Retrieve, update, or delete a company."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)
    try:
        company = Company.objects.get(pk=pk)
    except Company.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(CompanySerializer(company).data)
    elif request.method == "PUT":
        serializer = CompanySerializer(company, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    elif request.method == "DELETE":
        company.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET", "POST"])
def division_list_create(request):
    """List divisions (optionally filtered by company) or create a new one."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

    if request.method == "GET":
        divisions = Division.objects.select_related("company", "manager").all()
        company_id = request.query_params.get("company_id")
        if company_id:
            divisions = divisions.filter(company_id=company_id)
        return Response(DivisionSerializer(divisions, many=True).data)
    elif request.method == "POST":
        serializer = DivisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(["GET", "PUT", "DELETE"])
def division_detail(request, pk):
    """Retrieve, update, or delete a division."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)
    try:
        division = Division.objects.select_related("company", "manager").get(pk=pk)
    except Division.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(DivisionSerializer(division).data)
    elif request.method == "PUT":
        serializer = DivisionSerializer(division, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    elif request.method == "DELETE":
        division.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET", "POST"])
def team_list_create(request):
    """List teams (optionally filtered by division) or create a new one."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

    if request.method == "GET":
        teams = Team.objects.select_related("division", "division__company", "manager").all()
        division_id = request.query_params.get("division_id")
        company_id = request.query_params.get("company_id")
        if division_id:
            teams = teams.filter(division_id=division_id)
        elif company_id:
            teams = teams.filter(division__company_id=company_id)
        return Response(TeamSerializer(teams, many=True).data)
    elif request.method == "POST":
        serializer = TeamSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(["GET", "PUT", "DELETE"])
def team_detail(request, pk):
    """Retrieve, update, or delete a team."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)
    try:
        team = Team.objects.select_related("division", "division__company", "manager").get(pk=pk)
    except Team.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(TeamSerializer(team).data)
    elif request.method == "PUT":
        serializer = TeamSerializer(team, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    elif request.method == "DELETE":
        team.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET"])
def org_tree(request):
    """Return the full organization tree: Companies → Divisions → Teams with members (admin/CEO only)."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

    companies = Company.objects.prefetch_related(
        'divisions', 'divisions__teams', 'divisions__manager', 'divisions__teams__manager',
        'employees', 'divisions__employees', 'divisions__teams__members',
    ).all()

    result = []
    for company in companies:
        divs = []
        for div in company.divisions.all():
            teams = []
            for team in div.teams.all():
                members = [
                    {"id": m.id, "username": m.username, "name": f"{m.first_name} {m.last_name}".strip() or m.username, "role": m.role}
                    for m in team.members.all()
                ]
                teams.append({
                    "id": team.id,
                    "name": team.name,
                    "description": team.description,
                    "manager": team.manager.username if team.manager else None,
                    "manager_name": f"{team.manager.first_name} {team.manager.last_name}".strip() if team.manager else None,
                    "member_count": len(members),
                    "members": members,
                })
            div_employees = [
                {"id": e.id, "username": e.username, "name": f"{e.first_name} {e.last_name}".strip() or e.username, "role": e.role}
                for e in div.employees.all() if not e.team
            ]
            divs.append({
                "id": div.id,
                "name": div.name,
                "description": div.description,
                "manager": div.manager.username if div.manager else None,
                "manager_name": f"{div.manager.first_name} {div.manager.last_name}".strip() if div.manager else None,
                "teams": teams,
                "employees": div_employees,
            })
        company_employees = [
            {"id": e.id, "username": e.username, "name": f"{e.first_name} {e.last_name}".strip() or e.username, "role": e.role}
            for e in company.employees.all() if not e.division
        ]
        result.append({
            "id": company.id,
            "name": company.name,
            "description": company.description,
            "divisions": divs,
            "employees": company_employees,
        })

    return Response(result)


# ---- Custom Role Management (admin/CEO only) ----

@api_view(["GET", "POST"])
def role_list_create(request):
    """List all custom roles or create a new one (admin/CEO only)."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

    if request.method == "GET":
        roles = CustomRole.objects.filter(is_active=True)
        return Response(CustomRoleSerializer(roles, many=True).data)
    elif request.method == "POST":
        serializer = CustomRoleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(["GET", "PUT", "DELETE"])
def role_detail(request, pk):
    """Retrieve, update, or delete a custom role (admin/CEO only)."""
    if not _is_admin_or_ceo(request.user):
        return Response({"error": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)
    try:
        role = CustomRole.objects.get(pk=pk)
    except CustomRole.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(CustomRoleSerializer(role).data)
    elif request.method == "PUT":
        serializer = CustomRoleSerializer(role, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    elif request.method == "DELETE":
        role.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---- Module Management (system administrator only) ----

@api_view(["GET", "PUT"])
def company_modules(request, pk):
    """Get or update the enabled modules for a company."""
    if not _is_system_admin(request.user):
        return Response({"error": "Permission denied. Only System Administrator can manage modules."}, status=status.HTTP_403_FORBIDDEN)
    try:
        company = Company.objects.get(pk=pk)
    except Company.DoesNotExist:
        return Response(status=status.HTTP_404_NOT_FOUND)

    if request.method == "GET":
        return Response(CompanyModulesSerializer(company).data)
    elif request.method == "PUT":
        modules = request.data.get("enabled_modules", [])
        # Validate: only allow known module IDs
        invalid = [m for m in modules if m not in ALL_MODULE_IDS]
        if invalid:
            return Response(
                {"error": f"Unknown modules: {', '.join(invalid)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        company.enabled_modules = modules
        company.save(update_fields=["enabled_modules"])
        return Response(CompanyModulesSerializer(company).data)


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
@throttle_classes([])
def user_modules(request):
    """Return the modules the current user can access."""
    user = request.user
    if not user.is_authenticated:
        return Response([])

    serializer = UserSerializer(user)
    modules = serializer.get_accessible_modules(user)

    # Return module details
    module_map = {m[0]: m[1] for m in MODULE_CHOICES}
    result = [
        {"id": mid, "label": module_map.get(mid, mid)}
        for mid in modules
        if mid in module_map
    ]
    return Response(result)


# ---- Launcher card order (read by all, written by the system administrator) ----

@api_view(["GET", "PUT"])
def launcher_order(request):
    """
    The order of the launcher cards for the caller's company.

    GET — any authenticated user, so every launcher shows the same order.
    PUT — System Administrator only, with ``{"order": ["finance", ...]}``.
    """
    user = request.user
    if not user.is_authenticated:
        return Response({"order": []})

    company = Company.objects.filter(pk=user.company_id).first() if user.company_id else None

    if request.method == "GET":
        return Response({"order": (company.launcher_order if company else []) or []})

    allowed = _is_system_admin(user) or bool(company and company.launcher_user_reorder)
    if not allowed:
        return Response(
            {"error": "Only System Administrator can reorder the launcher."},
            status=status.HTTP_403_FORBIDDEN,
        )
    if company is None:
        return Response(
            {"error": "You are not assigned to a company, so there is no launcher order to save."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    order = request.data.get("order", [])
    if not isinstance(order, list) or any(not isinstance(item, str) for item in order):
        return Response(
            {"error": "order must be a list of module ids."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    # Keep known ids once each, in the given order.
    cleaned: list[str] = []
    for module_id in order:
        if module_id in ALL_MODULE_IDS and module_id not in cleaned:
            cleaned.append(module_id)

    company.launcher_order = cleaned
    company.save(update_fields=["launcher_order"])
    return Response({"order": cleaned})


# ---- Live presence (used by the launcher footer) ----

@api_view(["GET"])
def online_user_count(request):
    """
    How many users of the caller's organization are active right now.

    Shares the messaging presence window, and the request itself refreshes the
    caller so an open session always counts as one.
    """
    user = request.user
    if not user.is_authenticated:
        return Response({"count": 0})

    now = timezone.now()
    ttl = getattr(settings, "NEXIVO_MESSAGING_PRESENCE_TTL_SECONDS", 90)
    User.objects.filter(pk=user.pk).update(last_seen_at=now)

    active = User.objects.filter(is_active=True, last_seen_at__gte=now - timedelta(seconds=ttl))
    if user.company_id:
        active = active.filter(company_id=user.company_id)
    else:
        active = active.filter(pk=user.pk)

    payload = {"count": active.count()}

    # The list of online users is only for the CEO and the system admin.
    role_val = (getattr(user, "role", "") or "").strip().lower()
    can_see_list = bool(
        getattr(user, "is_superuser", False) or role_val in ("ceo", "admin")
    )
    if can_see_list:
        online = active.select_related("division", "team").order_by(
            "first_name", "last_name", "username",
        )
        payload["users"] = [
            {
                "id": item.id,
                "name": item.get_full_name() or item.username,
                "username": item.username,
                "role": item.role,
                "division": item.division.name if item.division_id else "",
                "team": item.team.name if item.team_id else "",
                "last_seen_at": item.last_seen_at.isoformat() if item.last_seen_at else None,
            }
            for item in online
        ]

    return Response(payload)


# ---- System-wide branding (logo + brand colors) ----

BRAND_DEFAULTS = {
    "id": None,
    "name": "NEXIVO",
    "logo_url": None,
    "primary_color": "#3678F6",
    "accent_color": "#24C6B2",
    "launcher_hero_url": None,
    "login_background_url": None,
    "launcher_user_reorder": False,
}


def _own_company(user):
    """
    The caller's own company — never a fallback.

    Branding is tenant data, so an authenticated request must be scoped to the
    company of the requesting user. A user with no company must not be able to
    read or write another organization's branding (the previous fallback to the
    first active company allowed exactly that for a company-less admin).
    """
    if not user or not getattr(user, "is_authenticated", False):
        return None
    return getattr(user, "company", None)


@api_view(["GET", "PUT", "PATCH"])
@permission_classes([permissions.IsAuthenticated])
def company_branding(request):
    """
    Read or update the system-wide branding for the caller's company.

    GET  — any authenticated user of that company.
    PUT  — CEO / Admin of that company. Accepts multipart (logo upload) or JSON.

    Strictly scoped to the caller's own company: there is no cross-tenant
    fallback here (only the public read falls back, for pre-login screens).
    """
    company = _own_company(request.user)

    if request.method in ("PUT", "PATCH"):
        if company is None:
            return Response(
                {"error": "You are not assigned to a company, so there is no branding to change. "
                          "Ask a superuser to assign your account to a company."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not _is_system_admin(request.user):
            return Response(
                {"error": "Only System Administrator can change system branding"},
                status=status.HTTP_403_FORBIDDEN,
            )
        # Explicit image removal (a blank ImageField value would be rejected)
        for flag, field, label in (
            ("clear_logo", "logo", "logo"),
            ("clear_launcher_hero", "launcher_hero", "launcher_hero"),
            ("clear_login_background", "login_background", "login_background"),
        ):
            if str(request.data.get(flag, "")).lower() in ("1", "true", "yes"):
                image = getattr(company, field)
                if image:
                    image.delete(save=False)
                setattr(company, field, None)
                company.save(update_fields=[label])

        serializer = CompanyBrandingSerializer(
            company, data=request.data, partial=True, context={"request": request}
        )
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        serializer.save()
        return Response(serializer.data)

    # GET
    if company is None:
        return Response(
            {"error": "You are not assigned to a company, so no branding is available."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return Response(CompanyBrandingSerializer(company, context={"request": request}).data)


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
@throttle_classes([])
def branding_public(request):
    """
    Public branding for pre-login screens (the login page must match the tenant).
    Returns NEXIVO defaults when no company is configured.
    """
    company = Company.objects.filter(is_active=True).order_by("id").first()
    if company is None:
        return Response(BRAND_DEFAULTS)
    return Response(CompanyBrandingSerializer(company, context={"request": request}).data)


# ---- Organization fonts (DOCX/XLSX preview) ----

FONT_EXTENSIONS = {".ttf", ".otf", ".woff", ".woff2"}
FONT_MAX_BYTES = 15 * 1024 * 1024


@api_view(["GET", "POST"])
def company_fonts(request):
    """List uploaded preview fonts; admins upload and delete them."""
    company = getattr(request.user, "company", None)
    if company is None:
        return Response({"detail": "کاربر به شرکتی متصل نیست."}, status=status.HTTP_400_BAD_REQUEST)

    from apps.core.media import signed_media_url

    if request.method == "GET":
        rows = CompanyFont.objects.filter(company=company)
        return Response([
            {"id": row.id, "name": row.name, "url": signed_media_url(row.file.name), "created_at": row.created_at}
            for row in rows
        ])

    if not _is_admin_or_ceo(request.user):
        return Response({"detail": "آپلود فونت فقط برای مدیران مجاز است."}, status=status.HTTP_403_FORBIDDEN)

    upload = request.FILES.get("file")
    if upload is None:
        return Response({"file": ["فایل فونت ارسال نشده است."]}, status=status.HTTP_400_BAD_REQUEST)
    suffix = "." + upload.name.rsplit(".", 1)[-1].lower() if "." in upload.name else ""
    if suffix not in FONT_EXTENSIONS:
        return Response({"file": ["فقط فایل‌های ttf، otf، woff و woff2 پشتیبانی می‌شوند."]}, status=status.HTTP_400_BAD_REQUEST)
    if upload.size > FONT_MAX_BYTES:
        return Response({"file": ["حجم فونت باید کمتر از ۱۵ مگابایت باشد."]}, status=status.HTTP_400_BAD_REQUEST)

    name = (request.data.get("name") or upload.name.rsplit(".", 1)[0]).strip()
    if not name:
        return Response({"name": ["نام فونت الزامی است."]}, status=status.HTTP_400_BAD_REQUEST)
    font = CompanyFont.objects.create(
        company=company, name=name, file=upload, uploaded_by=request.user,
    )
    return Response(
        {"id": font.id, "name": font.name, "url": signed_media_url(font.file.name), "created_at": font.created_at},
        status=status.HTTP_201_CREATED,
    )


@api_view(["DELETE"])
def company_font_detail(request, pk):
    if not _is_admin_or_ceo(request.user):
        return Response({"detail": "حذف فونت فقط برای مدیران مجاز است."}, status=status.HTTP_403_FORBIDDEN)
    font = CompanyFont.objects.filter(pk=pk, company=getattr(request.user, "company", None)).first()
    if font is None:
        return Response({"detail": "فونت یافت نشد."}, status=status.HTTP_404_NOT_FOUND)
    font.file.delete(save=False)
    font.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)
