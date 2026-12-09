"""مرخصی و ماموریت کارکنان — API، گردش تأیید و قواعد دسترسی.

گردش تأیید (هر مرحله فقط در صورت وجود تأییدکننده ساخته می‌شود):
    درخواست‌کننده → سرپرست تیم (اگر تیم و سرپرست دارد) → مدیر واحد → مدیر اداری

مدیر اداری آخرین مرحله است و با تأیید او درخواست «تأیید و ثبت شده» می‌شود و
زمان/کاربر ثبت در سیستم ذخیره می‌گردد.
"""

from __future__ import annotations

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.models import Division, Team, User
from apps.accounts.permissions import RequireModule
from apps.core.responses import (
    business_rule_error,
    forbidden_response,
    not_found_response,
    success_response,
    validation_error_response,
)

from .models import StaffRequest, StaffRequestApproval

_OFFICE_PERM = RequireModule.for_module("office")()


# ─────────────────────────────────────────────────────────────────────────────
# Serializers
# ─────────────────────────────────────────────────────────────────────────────


def _user_label(user) -> str:
    if not user:
        return ""
    return user.get_full_name() or user.username


def _serialize_approval(approval: StaffRequestApproval) -> dict:
    return {
        "id": approval.id,
        "step": approval.step,
        "role": approval.role,
        "role_display": approval.get_role_display(),
        "approver": approval.approver_id,
        "approver_name": _user_label(approval.approver),
        "status": approval.status,
        "status_display": approval.get_status_display(),
        "note": approval.note,
        "acted_at": approval.acted_at,
    }


def _serialize_request(req: StaffRequest, user) -> dict:
    approvals = list(req.approvals.select_related("approver").order_by("step"))
    current = next((a for a in approvals if a.status == StaffRequestApproval.STATUS_PENDING), None)
    return {
        "id": req.id,
        "request_type": req.request_type,
        "request_type_display": req.get_request_type_display(),
        "mode": req.mode,
        "mode_display": req.get_mode_display(),
        "requester": req.requester_id,
        "requester_name": _user_label(req.requester),
        "requester_division": req.requester.division.name if req.requester.division_id else "",
        "requester_team": req.requester.team.name if req.requester.team_id else "",
        "start_date": req.start_date,
        "end_date": req.end_date,
        "start_time": req.start_time,
        "end_time": req.end_time,
        "days": req.days,
        "hours": req.hours,
        "reason": req.reason,
        "mission_description": req.mission_description,
        "mission_location": req.mission_location,
        "transport": req.transport,
        "transport_display": req.get_transport_display() if req.transport else "",
        "status": req.status,
        "status_display": req.get_status_display(),
        "current_step_display": current.get_role_display() if current else req.get_status_display(),
        "current_approver_name": _user_label(current.approver) if current else "",
        "is_current_approver": bool(current and _can_act(user, current)),
        "can_cancel": req.status == StaffRequest.STATUS_PENDING and req.requester_id == user.id,
        "approvals": [_serialize_approval(a) for a in approvals],
        "registered_at": req.registered_at,
        "registered_by_name": _user_label(req.registered_by),
        "created_at": req.created_at,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Workflow
# ─────────────────────────────────────────────────────────────────────────────


def _is_office_manager(user) -> bool:
    if not user or not user.is_authenticated:
        return False
    if getattr(user, "is_superuser", False):
        return True
    return bool(getattr(user, "is_office_manager", False))


def _can_view_all(user) -> bool:
    """آیا کاربر نقش سرپرستی/مدیریتی دارد و می‌تواند درخواست‌های دیگران را ببیند؟"""
    if _is_office_manager(user):
        return True
    if getattr(user, "role", "") in ("ceo", "admin", "deputy"):
        return True
    if Team.objects.filter(manager=user).exists() or Division.objects.filter(manager=user).exists():
        return True
    return StaffRequestApproval.objects.filter(approver=user).exists()


def _can_act(user, approval: StaffRequestApproval) -> bool:
    """تأییدکنندهٔ همان مرحله، یا هر مدیر اداری برای مرحلهٔ مدیر اداری."""
    if approval.status != StaffRequestApproval.STATUS_PENDING:
        return False
    if approval.approver_id and approval.approver_id == user.id:
        return True
    if approval.role == StaffRequestApproval.ROLE_OFFICE_MANAGER:
        if _is_office_manager(user):
            return True
        return getattr(user, "role", "") in ("ceo", "admin")
    return False


def _notify_pending_approval(req: StaffRequest, approval: StaffRequestApproval | None, actor=None) -> None:
    """اعلان در فید اعلانات سیستم برای تأییدکنندهٔ مرحلهٔ جاری."""
    if approval is None or approval.status != StaffRequestApproval.STATUS_PENDING:
        return

    from apps.dashboards.models import Notification

    if approval.role == StaffRequestApproval.ROLE_OFFICE_MANAGER:
        recipients = list(
            User.objects.filter(
                company=req.company_id, is_office_manager=True, is_active=True
            )
        )
        if not recipients and approval.approver_id:
            recipients = [approval.approver]
    else:
        recipients = [approval.approver] if approval.approver_id else []

    is_mission = req.request_type == StaffRequest.KIND_MISSION
    kind_label = "ماموریت" if is_mission else "مرخصی"
    title = f"درخواست {kind_label} در انتظار تأیید شما"
    message = (
        f"{_user_label(req.requester)} درخواست {kind_label} ثبت کرده است؛ "
        f"مرحلهٔ «{approval.get_role_display()}» منتظر تصمیم شماست."
    )
    for recipient in recipients:
        if recipient is None or not recipient.is_active:
            continue
        if actor is not None and recipient.id == getattr(actor, "id", None):
            continue
        Notification.objects.create(
            recipient=recipient,
            notification_type="system",
            title=title,
            message=message,
            target_type="office_mission_request" if is_mission else "office_leave_request",
            target_id=str(req.id),
        )


def build_chain(req: StaffRequest) -> None:
    """ساخت مراحل تأیید بر اساس ساختار سازمانی درخواست‌کننده."""
    requester = req.requester
    seen: set[int] = {requester.id}
    steps: list[tuple[str, User | None]] = []

    team = requester.team
    if team is not None and team.manager_id and team.manager_id not in seen:
        steps.append((StaffRequestApproval.ROLE_TEAM_LEAD, team.manager))
        seen.add(team.manager_id)

    division = requester.division
    if division is not None and division.manager_id and division.manager_id not in seen:
        steps.append((StaffRequestApproval.ROLE_DIVISION_MANAGER, division.manager))
        seen.add(division.manager_id)

    office_manager = (
        User.objects.filter(
            company=req.company_id, is_office_manager=True, is_active=True
        )
        .exclude(id__in=seen)
        .order_by("id")
        .first()
    )
    if office_manager is not None:
        steps.append((StaffRequestApproval.ROLE_OFFICE_MANAGER, office_manager))

    for index, (role, approver) in enumerate(steps, start=1):
        StaffRequestApproval.objects.create(
            request=req, step=index, role=role, approver=approver
        )

    # سازمانی که هیچ تأییدکننده‌ای ندارد: درخواست بلافاصله ثبت می‌شود.
    if not steps:
        req.status = StaffRequest.STATUS_APPROVED
        req.registered_at = timezone.now()
        req.save(update_fields=["status", "registered_at", "updated_at"])
        return

    _notify_pending_approval(req, _pending_approval(req), actor=req.requester)


def _pending_approval(req: StaffRequest):
    return (
        req.approvals.filter(status=StaffRequestApproval.STATUS_PENDING)
        .select_related("approver")
        .order_by("step")
        .first()
    )


def _advance(req: StaffRequest, approval: StaffRequestApproval, user, note: str, reject: bool) -> None:
    approval.status = (
        StaffRequestApproval.STATUS_REJECTED if reject else StaffRequestApproval.STATUS_APPROVED
    )
    approval.note = note[:300]
    approval.acted_at = timezone.now()
    approval.save(update_fields=["status", "note", "acted_at"])

    if reject:
        req.status = StaffRequest.STATUS_REJECTED
        # مراحل باقی‌مانده دیگر منتظر نمی‌مانند.
        req.approvals.filter(status=StaffRequestApproval.STATUS_PENDING).update(
            status=StaffRequestApproval.STATUS_REJECTED, acted_at=timezone.now()
        )
        req.save(update_fields=["status", "updated_at"])
        return

    remaining = req.approvals.filter(status=StaffRequestApproval.STATUS_PENDING).exists()
    if remaining:
        req.save(update_fields=["updated_at"])
        _notify_pending_approval(req, _pending_approval(req), actor=user)
        return

    # آخرین مرحله (مدیر اداری) = ثبت نهایی در سیستم
    req.status = StaffRequest.STATUS_APPROVED
    req.registered_at = timezone.now()
    req.registered_by = user
    req.save(update_fields=["status", "registered_at", "registered_by", "updated_at"])


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────


def _gate(request):
    if not _OFFICE_PERM.has_permission(request, None):
        return forbidden_response("Module 'office' is not enabled")
    if not request.user.company_id:
        return forbidden_response("User is not attached to a company")
    return None


def _visible_requests(user):
    """درخواست‌های خودم + درخواست‌هایی که منتظر تأیید من هستند + دید مدیر اداری."""
    base = StaffRequest.objects.filter(company=user.company_id).select_related(
        "requester", "requester__division", "requester__team", "registered_by"
    )
    if _is_office_manager(user):
        return base
    if user.role in ("ceo", "admin"):
        return base
    # سایر کاربران: فقط درخواست‌های خودشان یا مراحلی که خودشان تأییدکنندهٔ آن هستند.
    return base.filter(
        Q(requester=user)
        | Q(
            approvals__status=StaffRequestApproval.STATUS_PENDING,
            approvals__approver=user,
        )
    ).distinct()


def _parse_date(value: str):
    from datetime import date

    try:
        return date.fromisoformat(str(value)[:10])
    except (TypeError, ValueError):
        return None


def _parse_time(value: str):
    from datetime import time

    if not value:
        return None
    text = str(value).strip()
    parts = text.split(":")
    if len(parts) < 2:
        return None
    try:
        return time(int(parts[0]), int(parts[1]))
    except (TypeError, ValueError):
        return None


# ─────────────────────────────────────────────────────────────────────────────
# Views
# ─────────────────────────────────────────────────────────────────────────────


@api_view(["GET", "POST"])
@permission_classes([permissions.IsAuthenticated])
def staff_requests(request):
    gate = _gate(request)
    if gate:
        return gate

    if request.method == "GET":
        qs = _visible_requests(request.user)
        request_type = request.query_params.get("type")
        if request_type in dict(StaffRequest.KIND_CHOICES):
            qs = qs.filter(request_type=request_type)
        status_filter = request.query_params.get("status")
        if status_filter in dict(StaffRequest.STATUS_CHOICES):
            qs = qs.filter(status=status_filter)
        scope = request.query_params.get("scope")
        if scope == "mine":
            qs = qs.filter(requester=request.user)
        elif scope == "inbox":
            qs = qs.filter(
                approvals__status=StaffRequestApproval.STATUS_PENDING,
                approvals__approver=request.user,
            ).distinct()
        rows = qs.order_by("-created_at")[:300]
        return success_response(data=[_serialize_request(r, request.user) for r in rows])

    data = request.data or {}
    request_type = data.get("request_type")
    if request_type not in dict(StaffRequest.KIND_CHOICES):
        return validation_error_response({"request_type": "نوع درخواست (مرخصی یا ماموریت) الزامی است."})

    mode = data.get("mode", StaffRequest.MODE_DAILY)
    if mode not in dict(StaffRequest.MODE_CHOICES):
        return validation_error_response({"mode": "نوع درخواست باید روزانه یا ساعتی باشد."})

    start_date = _parse_date(data.get("start_date"))
    end_date = _parse_date(data.get("end_date")) or start_date
    if not start_date:
        return validation_error_response({"start_date": "تاریخ شروع الزامی است."})
    if end_date < start_date:
        return validation_error_response({"end_date": "تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد."})

    start_time = end_time = None
    if mode == StaffRequest.MODE_HOURLY:
        start_time = _parse_time(data.get("start_time"))
        end_time = _parse_time(data.get("end_time"))
        if not start_time or not end_time:
            return validation_error_response(
                {"start_time": "برای درخواست ساعتی، ساعت شروع و پایان الزامی است."}
            )
        if start_time == end_time:
            return validation_error_response({"end_time": "ساعت پایان باید با ساعت شروع متفاوت باشد."})

    payload = dict(
        company=request.user.company,
        created_by=request.user,
        requester=request.user,
        request_type=request_type,
        mode=mode,
        start_date=start_date,
        end_date=end_date,
        start_time=start_time,
        end_time=end_time,
        reason=(data.get("reason") or "").strip(),
    )

    if request_type == StaffRequest.KIND_MISSION:
        description = (data.get("mission_description") or "").strip()
        location = (data.get("mission_location") or "").strip()
        transport = (data.get("transport") or "").strip()
        if not description:
            return validation_error_response({"mission_description": "شرح ماموریت الزامی است."})
        if not location:
            return validation_error_response({"mission_location": "محل ماموریت الزامی است."})
        if transport not in dict(StaffRequest.TRANSPORT_CHOICES):
            return validation_error_response({"transport": "نوع ایاب و ذهاب را انتخاب کنید."})
        payload.update(
            mission_description=description, mission_location=location, transport=transport
        )

    with transaction.atomic():
        req = StaffRequest.objects.create(**payload)
        build_chain(req)

    req.refresh_from_db()
    return success_response(
        data=_serialize_request(req, request.user),
        message="درخواست ثبت شد و به گردش تأیید ارسال گردید.",
    )


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def staff_request_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    req = _visible_requests(request.user).filter(pk=pk).first()
    if not req:
        return not_found_response("درخواست یافت نشد.")
    return success_response(data=_serialize_request(req, request.user))


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def staff_request_approve(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    req = StaffRequest.objects.filter(pk=pk, company=request.user.company_id).select_related(
        "requester"
    ).first()
    if not req:
        return not_found_response("درخواست یافت نشد.")
    if req.status != StaffRequest.STATUS_PENDING:
        return business_rule_error("این درخواست در وضعیت در انتظار تأیید نیست.")

    approval = _pending_approval(req)
    if not approval:
        return business_rule_error("مرحلهٔ تأیید فعالی برای این درخواست وجود ندارد.")
    if not _can_act(request.user, approval):
        return forbidden_response("تأیید این مرحله در حیطهٔ اختیار شما نیست.")

    note = (request.data or {}).get("note", "")
    with transaction.atomic():
        _advance(req, approval, request.user, note, reject=False)

    req.refresh_from_db()
    return success_response(
        data=_serialize_request(req, request.user),
        message="درخواست تأیید شد.",
    )


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def staff_request_reject(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    req = StaffRequest.objects.filter(pk=pk, company=request.user.company_id).select_related(
        "requester"
    ).first()
    if not req:
        return not_found_response("درخواست یافت نشد.")
    if req.status != StaffRequest.STATUS_PENDING:
        return business_rule_error("این درخواست در وضعیت در انتظار تأیید نیست.")

    approval = _pending_approval(req)
    if not approval:
        return business_rule_error("مرحلهٔ تأیید فعالی برای این درخواست وجود ندارد.")
    if not _can_act(request.user, approval):
        return forbidden_response("رد این مرحله در حیطهٔ اختیار شما نیست.")

    note = (request.data or {}).get("note", "")
    if not str(note).strip():
        return validation_error_response({"note": "ثبت دلیل رد درخواست الزامی است."})

    with transaction.atomic():
        _advance(req, approval, request.user, note, reject=True)

    req.refresh_from_db()
    return success_response(data=_serialize_request(req, request.user), message="درخواست رد شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def staff_request_cancel(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    req = StaffRequest.objects.filter(pk=pk, company=request.user.company_id).select_related(
        "requester"
    ).first()
    if not req:
        return not_found_response("درخواست یافت نشد.")
    if req.requester_id != request.user.id:
        return forbidden_response("فقط درخواست‌کننده می‌تواند درخواست را لغو کند.")
    if req.status != StaffRequest.STATUS_PENDING:
        return business_rule_error("فقط درخواست در انتظار تأیید قابل لغو است.")

    req.status = StaffRequest.STATUS_CANCELLED
    req.approvals.filter(status=StaffRequestApproval.STATUS_PENDING).update(
        status=StaffRequestApproval.STATUS_REJECTED,
        note="درخواست توسط درخواست‌کننده لغو شد.",
        acted_at=timezone.now(),
    )
    req.save(update_fields=["status", "updated_at"])
    return success_response(data=_serialize_request(req, request.user), message="درخواست لغو شد.")


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def staff_request_meta(request):
    """اطلاعات کمکی فرم: تأییدکننده‌های احتمالی و نقش‌ها."""
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    team_manager = user.team.manager if user.team_id and user.team.manager_id else None
    division_manager = (
        user.division.manager if user.division_id and user.division.manager_id else None
    )
    office_managers = User.objects.filter(
        company=user.company_id, is_office_manager=True, is_active=True
    ).order_by("id")
    return success_response(
        data={
            "request_types": [
                {"value": key, "label": label} for key, label in StaffRequest.KIND_CHOICES
            ],
            "modes": [{"value": key, "label": label} for key, label in StaffRequest.MODE_CHOICES],
            "transports": [
                {"value": key, "label": label} for key, label in StaffRequest.TRANSPORT_CHOICES
            ],
            "team_manager": _user_label(team_manager),
            "division_manager": _user_label(division_manager),
            "office_managers": [_user_label(u) for u in office_managers],
            "is_office_manager": _is_office_manager(user),
            "can_view_all": _can_view_all(user),
        }
    )
