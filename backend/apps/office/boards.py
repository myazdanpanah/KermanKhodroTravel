"""تختهٔ وظایف تیمی — API، قواعد دسترسی، ترکینگ زمان و یادآوری.

ساختار: برد → ستون → کارت. هر کارت می‌تواند مسئول، سررسید، نظر و ثبت زمان
(تایمر یا دستی) داشته باشد. بردها بر اساس دامنهٔ دسترسی (شرکت/واحد/تیم/اعضا)
دیده می‌شوند؛ مدیرعامل، قائم‌مقام، مدیر اداری و ادمین همهٔ بردها را می‌بینند.
"""

from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework import permissions
from rest_framework.decorators import api_view, permission_classes

from apps.accounts.models import CustomRole, Division, Team, User
from apps.accounts.permissions import RequireModule
from apps.core.responses import (
    business_rule_error,
    forbidden_response,
    not_found_response,
    success_response,
    validation_error_response,
)

from .models import (
    BoardCard,
    BoardCardComment,
    BoardCardEvent,
    BoardColumn,
    BoardMember,
    BoardTimeEntry,
    TaskBoard,
)

_OFFICE_PERM = RequireModule.for_module("office")()

FULL_ACCESS_ROLES = ("admin", "ceo", "deputy", "vice_ceo", "deputy_ceo", "ghaem_magham")


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────


def _user_label(user) -> str:
    if not user:
        return ""
    return user.get_full_name() or user.username


def _gate(request):
    if not _OFFICE_PERM.has_permission(request, None):
        return forbidden_response("Module 'office' is not enabled")
    if not request.user.company_id:
        return forbidden_response("User is not attached to a company")
    return None


def _has_full_access(user) -> bool:
    """مدیرعامل، قائم‌مقام، مدیر اداری و ادمین همهٔ بردها را مدیریت می‌کنند."""
    if getattr(user, "is_superuser", False) or getattr(user, "is_staff", False):
        return True
    if getattr(user, "is_office_manager", False):
        return True
    role = (getattr(user, "role", "") or "").strip().lower()
    if role in FULL_ACCESS_ROLES:
        return True
    if role:
        label = (
            CustomRole.objects.filter(value__iexact=role, is_active=True)
            .values_list("label", flat=True)
            .first()
            or ""
        )
        if any(word in label for word in ("مدیرعامل", "مدیر عامل", "قائم")):
            return True
    return False


def _access_ctx(user) -> dict:
    return {
        "full": _has_full_access(user),
        "divisions": set(Division.objects.filter(manager=user).values_list("id", flat=True)),
        "teams": set(Team.objects.filter(manager=user).values_list("id", flat=True)),
    }


def visible_boards(user, ctx=None):
    """بردهایی که کاربر مجاز به دیدنشان است."""
    ctx = ctx or _access_ctx(user)
    qs = TaskBoard.objects.filter(company=user.company_id, is_active=True)
    if ctx["full"]:
        return qs
    q = Q(visibility=TaskBoard.VISIBILITY_COMPANY) | Q(created_by=user) | Q(members__user=user)
    if ctx["divisions"]:
        q |= Q(visibility=TaskBoard.VISIBILITY_DIVISION, division_id__in=ctx["divisions"])
    if ctx["teams"]:
        q |= Q(visibility=TaskBoard.VISIBILITY_TEAM, team_id__in=ctx["teams"])
    return qs.filter(q).distinct()


def can_manage_board(user, board, ctx=None) -> bool:
    ctx = ctx or _access_ctx(user)
    if ctx["full"]:
        return True
    if board.created_by_id == user.id:
        return True
    return BoardMember.objects.filter(board=board, user=user, role=BoardMember.ROLE_MANAGER).exists()


def _get_board(user, pk, ctx=None):
    return visible_boards(user, ctx).select_related("division", "team", "created_by").filter(pk=pk).first()


def _get_card(user, pk, ctx=None):
    ctx = ctx or _access_ctx(user)
    card = (
        BoardCard.objects.select_related(
            "board", "column", "assignee", "created_by", "board__created_by"
        )
        .filter(pk=pk, board__in=visible_boards(user, ctx))
        .first()
    )
    return card


def _log(card, actor, action, note="", metadata=None):
    return BoardCardEvent.objects.create(
        card=card, actor=actor, action=action, note=(note or "")[:300], metadata=metadata or {}
    )


def _minutes_for(card) -> dict:
    total = 0
    for entry in card.time_entries.all():
        total += entry.duration_minutes()
    return {"total": total}


def _card_payload(card, user, ctx, *, full=False) -> dict:
    entries = list(card.time_entries.select_related("user").all())
    total_minutes = sum(entry.duration_minutes() for entry in entries)
    running = next((e for e in entries if e.is_running and e.user_id == user.id), None)
    can_manage = can_manage_board(user, card.board, ctx)
    can_edit = can_manage or card.created_by_id == user.id or card.assignee_id == user.id
    payload = {
        "id": card.id,
        "board": card.board_id,
        "column": card.column_id,
        "title": card.title,
        "description": card.description,
        "priority": card.priority,
        "priority_display": card.get_priority_display(),
        "assignee": card.assignee_id,
        "assignee_name": _user_label(card.assignee),
        "created_by_name": _user_label(card.created_by),
        "due_at": card.due_at,
        "due_at_jalali": card.due_at_jalali,
        "position": card.position,
        "is_done": card.is_done,
        "is_overdue": card.is_overdue,
        "is_archived": card.is_archived,
        "time_estimate_minutes": card.time_estimate_minutes,
        "time_spent_minutes": total_minutes,
        "running_entry_id": running.id if running else None,
        "running_started_at": running.started_at if running else None,
        "comments_count": card.comments.count(),
        "can_edit": can_edit,
        "can_manage": can_manage,
        "created_at": card.created_at,
        "updated_at": card.updated_at,
    }
    if full:
        payload.update(
            {
                "comments": [
                    {
                        "id": c.id,
                        "author": c.author_id,
                        "author_name": _user_label(c.author),
                        "body": c.body,
                        "created_at": c.created_at,
                    }
                    for c in card.comments.select_related("author")
                ],
                "time_entries": [
                    {
                        "id": e.id,
                        "user": e.user_id,
                        "user_name": _user_label(e.user),
                        "started_at": e.started_at,
                        "ended_at": e.ended_at,
                        "minutes": e.duration_minutes(),
                        "note": e.note,
                        "is_manual": e.is_manual,
                        "is_running": e.is_running,
                        "is_mine": e.user_id == user.id,
                    }
                    for e in entries
                ],
                "events": [
                    {
                        "id": ev.id,
                        "actor_name": _user_label(ev.actor),
                        "action": ev.action,
                        "note": ev.note,
                        "created_at": ev.created_at,
                    }
                    for ev in card.events.select_related("actor")[:30]
                ],
            }
        )
    return payload


def _column_payload(column, user, ctx) -> dict:
    cards = [
        _card_payload(card, user, ctx)
        for card in column.cards.select_related("assignee", "created_by", "column", "board").filter(
            is_archived=False
        )
    ]
    return {
        "id": column.id,
        "name": column.name,
        "position": column.position,
        "is_done": column.is_done,
        "cards": cards,
    }


def _board_payload(board, user, ctx=None, *, with_columns=True) -> dict:
    ctx = ctx or _access_ctx(user)
    members = list(board.members.select_related("user"))
    payload = {
        "id": board.id,
        "name": board.name,
        "description": board.description,
        "cover_image": board.cover_image.url if board.cover_image else "",
        "visibility": board.visibility,
        "visibility_display": board.get_visibility_display(),
        "division": board.division_id,
        "division_name": board.division.name if board.division_id else "",
        "team": board.team_id,
        "team_name": board.team.name if board.team_id else "",
        "is_active": board.is_active,
        "reminder_enabled": board.reminder_enabled,
        "reminder_hours_before": board.reminder_hours_before,
        "remind_overdue": board.remind_overdue,
        "created_by": board.created_by_id,
        "created_by_name": _user_label(board.created_by),
        "members": [
            {
                "id": m.id,
                "user": m.user_id,
                "user_name": _user_label(m.user),
                "role": m.role,
                "role_display": m.get_role_display(),
            }
            for m in members
        ],
        "card_count": board.cards.filter(is_archived=False).count(),
        "can_manage": can_manage_board(user, board, ctx),
        "can_create_card": True,
    }
    if with_columns:
        columns = list(board.columns.all())
        payload["columns"] = [_column_payload(c, user, ctx) for c in columns]
    return payload


COVER_MAX_BYTES = 5 * 1024 * 1024
COVER_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}


def _cover_error(upload):
    """Return a Persian error for a bad board cover file, or None when it is fine."""
    if upload is None:
        return None
    content_type = (getattr(upload, "content_type", "") or "").lower()
    if content_type not in COVER_TYPES:
        return "فرمت تصویر مجاز نیست؛ فقط JPG، PNG، WEBP یا GIF بفرستید."
    if upload.size > COVER_MAX_BYTES:
        return "حجم تصویر باید کمتر از ۵ مگابایت باشد."
    try:
        from PIL import Image

        Image.open(upload).verify()
    except Exception:
        return "فایل انتخاب‌شده تصویر معتبر نیست."
    finally:
        try:
            upload.seek(0)
        except Exception:
            pass
    return None


def _parse_dt(value):
    if not value:
        return None
    try:
        parsed = timezone.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed)
    return parsed


def _touch_completed(card, moved_by):
    """کارت در ستون «انجام‌شده» برود، زمان اتمام ثبت و تایمرها بسته می‌شوند."""
    if card.column.is_done:
        if card.completed_at is None:
            card.completed_at = timezone.now()
        BoardTimeEntry.objects.filter(card=card, ended_at__isnull=True).update(
            ended_at=timezone.now(), note="بسته‌شده با اتمام کارت"
        )
    else:
        card.completed_at = None


# ─────────────────────────────────────────────────────────────────────────────
# اطلاع‌رسانی: اعلان داخلی، ایمیل و پیام‌رسان اوربیت
# ─────────────────────────────────────────────────────────────────────────────


def _notify_in_app(user, title, message, card):
    from apps.dashboards.models import Notification

    if user is None or user.company_id != card.board.company_id:
        return
    Notification.objects.create(
        recipient=user,
        notification_type="system",
        title=title,
        message=message,
        target_type="office_board_card",
        target_id=str(card.id),
    )


def _send_email(user, subject, message):
    host = getattr(settings, "EMAIL_HOST", "") or ""
    if not host or not getattr(user, "email", ""):
        return
    from django.core.mail import send_mail

    try:
        send_mail(
            subject,
            message,
            getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@nexivo.local"),
            [user.email],
            fail_silently=True,
        )
    except Exception:  # noqa: BLE001 — یک کانال خراب نباید یادآوری را متوقف کند
        pass


def _send_orbit_message(actor, user, text):
    """پیام مستقیم در پیام‌رسان داخلی (اوربیت). خطاها نادیده گرفته می‌شوند."""
    if actor is None or user is None or actor.id == user.id:
        return
    try:
        from apps.messaging.services.conversation_service import get_or_create_direct_conversation
        from apps.messaging.services.message_service import send_message

        conversation, _created = get_or_create_direct_conversation(actor.company_id, actor, user)
        send_message(actor.company_id, actor, conversation.id, text)
    except Exception:  # noqa: BLE001
        pass


def deliver_card_reminder(card, recipients, title, message):
    """یادآوری از هر سه کانال: اعلان داخلی، ایمیل و پیام‌رسان."""
    actor = card.board.created_by or card.created_by
    for user in recipients:
        if user is None or not user.is_active:
            continue
        _notify_in_app(user, title, message, card)
        _send_email(user, title, message)
        _send_orbit_message(actor, user, f"{title}\n{message}")


def notify_card_assignment(card, actor):
    assignee = card.assignee
    if assignee is None or assignee.id == getattr(actor, "id", None):
        return
    title = "کار جدیدی به شما واگذار شد"
    message = f"کارت «{card.title}» در برد «{card.board.name}» به شما واگذار شد."
    if card.due_at:
        when = card.due_at_jalali or timezone.localtime(card.due_at).strftime("%Y-%m-%d %H:%M")
        message += f" سررسید: {when}."
    deliver_card_reminder(card, [assignee], title, message)


# ─────────────────────────────────────────────────────────────────────────────
# Meta
# ─────────────────────────────────────────────────────────────────────────────


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def board_meta(request):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    users = (
        User.objects.filter(company=user.company_id, is_active=True)
        .select_related("division", "team")
        .order_by("first_name", "last_name", "username")[:1000]
    )
    return success_response(
        data={
            "users": [
                {
                    "id": u.id,
                    "name": _user_label(u),
                    "role": u.role,
                    "division": u.division_id,
                    "division_name": u.division.name if u.division_id else "",
                    "team_name": u.team.name if u.team_id else "",
                    "email": u.email,
                }
                for u in users
            ],
            "divisions": list(
                Division.objects.filter(company=user.company_id).values("id", "name")
            ),
            "teams": list(
                Team.objects.filter(division__company=user.company_id).values(
                    "id", "name", "division"
                )
            ),
            "visibilities": [
                {"value": key, "label": label} for key, label in TaskBoard.VISIBILITY_CHOICES
            ],
            "priorities": [
                {"value": key, "label": label} for key, label in BoardCard.PRIORITY_CHOICES
            ],
            "full_access": ctx["full"],
            "managed_divisions": sorted(ctx["divisions"]),
            "managed_teams": sorted(ctx["teams"]),
        }
    )


# ─────────────────────────────────────────────────────────────────────────────
# Boards
# ─────────────────────────────────────────────────────────────────────────────


@api_view(["GET", "POST"])
@permission_classes([permissions.IsAuthenticated])
def boards(request):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)

    if request.method == "GET":
        rows = visible_boards(user, ctx).select_related("division", "team", "created_by")
        return success_response(data=[_board_payload(b, user, ctx, with_columns=False) for b in rows])

    data = request.data or {}
    name = (data.get("name") or "").strip()
    if not name:
        return validation_error_response(
            message="نام برد الزامی است.", field_errors={"name": "نام برد الزامی است."}
        )
    visibility = data.get("visibility", TaskBoard.VISIBILITY_TEAM)
    if visibility not in dict(TaskBoard.VISIBILITY_CHOICES):
        return validation_error_response(message="دامنهٔ دسترسی برد معتبر نیست.")

    cover = request.FILES.get("cover_image")
    cover_error = _cover_error(cover)
    if cover_error:
        return validation_error_response(message=cover_error)

    if not (ctx["full"] or ctx["divisions"] or ctx["teams"] or getattr(user, "can_manage_settings", False)):
        return forbidden_response("ساخت برد فقط برای مدیران واحد، تیم و مدیران ارشد مجاز است.")

    division = team = None
    if data.get("division_id"):
        division = Division.objects.filter(pk=data["division_id"], company=user.company_id).first()
        if division is None:
            return validation_error_response(message="واحد انتخاب‌شده معتبر نیست.")
    if data.get("team_id"):
        team = Team.objects.filter(pk=data["team_id"], division__company=user.company_id).first()
        if team is None:
            return validation_error_response(message="تیم انتخاب‌شده معتبر نیست.")
        division = team.division
    if visibility == TaskBoard.VISIBILITY_DIVISION and division is None:
        return validation_error_response(message="برای برد واحد، انتخاب واحد الزامی است.")
    if visibility == TaskBoard.VISIBILITY_TEAM and team is None:
        return validation_error_response(message="برای برد تیم، انتخاب تیم الزامی است.")

    with transaction.atomic():
        board = TaskBoard.objects.create(
            company=user.company,
            created_by=user,
            updated_by=user,
            name=name,
            description=(data.get("description") or "").strip(),
            cover_image=cover,
            visibility=visibility,
            division=division,
            team=team,
            reminder_enabled=bool(data.get("reminder_enabled", True)),
            reminder_hours_before=int(data.get("reminder_hours_before") or 24),
            remind_overdue=bool(data.get("remind_overdue", True)),
        )
        BoardMember.objects.create(board=board, user=user, role=BoardMember.ROLE_MANAGER)
        defaults = data.get("columns") or [
            {"name": "در انتظار", "is_done": False},
            {"name": "در انجام", "is_done": False},
            {"name": "انجام‌شده", "is_done": True},
        ]
        for index, item in enumerate(defaults):
            BoardColumn.objects.create(
                board=board,
                name=(item.get("name") or f"ستون {index + 1}")[:100],
                position=index,
                is_done=bool(item.get("is_done")),
            )

    board.refresh_from_db()
    return success_response(
        data=_board_payload(board, user, ctx), message="برد ایجاد شد."
    )


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([permissions.IsAuthenticated])
def board_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    board = _get_board(user, pk, ctx)
    if not board:
        return not_found_response("برد یافت نشد.")

    if request.method == "GET":
        return success_response(data=_board_payload(board, user, ctx))

    if not can_manage_board(user, board, ctx):
        return forbidden_response("ویرایش این برد در حیطهٔ اختیار شما نیست.")

    if request.method == "DELETE":
        board.is_active = False
        board.updated_by = user
        board.save(update_fields=["is_active", "updated_by", "updated_at"])
        return success_response(message="برد بسته شد.")

    data = request.data or {}
    if "name" in data:
        name = (data.get("name") or "").strip()
        if not name:
            return validation_error_response(message="نام برد نمی‌تواند خالی باشد.")
        board.name = name
    if "description" in data:
        board.description = (data.get("description") or "").strip()
    if "reminder_enabled" in data:
        board.reminder_enabled = bool(data["reminder_enabled"])
    if "reminder_hours_before" in data:
        try:
            board.reminder_hours_before = max(1, min(720, int(data["reminder_hours_before"])))
        except (TypeError, ValueError):
            return validation_error_response(message="ساعت یادآوری معتبر نیست.")
    if "remind_overdue" in data:
        board.remind_overdue = bool(data["remind_overdue"])
    upload = request.FILES.get("cover_image")
    cover_error = _cover_error(upload)
    if cover_error:
        return validation_error_response(message=cover_error)
    if upload is not None:
        board.cover_image = upload
    if str(data.get("clear_cover", "")).lower() in ("1", "true", "yes"):
        if board.cover_image:
            board.cover_image.delete(save=False)
        board.cover_image = None
    board.updated_by = user
    board.save()
    return success_response(data=_board_payload(board, user, ctx), message="برد به‌روز شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def board_members(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    board = _get_board(user, pk, ctx)
    if not board:
        return not_found_response("برد یافت نشد.")
    if not can_manage_board(user, board, ctx):
        return forbidden_response("مدیریت اعضای این برد در حیطهٔ اختیار شما نیست.")

    data = request.data or {}
    if request.data.get("remove"):
        member = board.members.filter(user_id=data.get("user_id")).first()
        if member:
            member.delete()
        return success_response(data=_board_payload(board, user, ctx), message="عضو برد حذف شد.")

    target = User.objects.filter(pk=data.get("user_id"), company=user.company_id, is_active=True).first()
    if target is None:
        return validation_error_response(message="کاربر انتخاب‌شده معتبر نیست.")
    role = data.get("role", BoardMember.ROLE_MEMBER)
    if role not in dict(BoardMember.ROLE_CHOICES):
        role = BoardMember.ROLE_MEMBER
    BoardMember.objects.update_or_create(board=board, user=target, defaults={"role": role})
    return success_response(data=_board_payload(board, user, ctx), message="عضو برد ذخیره شد.")


# ─────────────────────────────────────────────────────────────────────────────
# Columns
# ─────────────────────────────────────────────────────────────────────────────


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def board_columns(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    board = _get_board(user, pk, ctx)
    if not board:
        return not_found_response("برد یافت نشد.")
    if not can_manage_board(user, board, ctx):
        return forbidden_response("افزودن ستون در حیطهٔ اختیار شما نیست.")

    name = (request.data.get("name") or "").strip()
    if not name:
        return validation_error_response(message="نام ستون الزامی است.")
    position = board.columns.count()
    BoardColumn.objects.create(
        board=board, name=name[:100], position=position, is_done=bool(request.data.get("is_done"))
    )
    return success_response(data=_board_payload(board, user, ctx), message="ستون اضافه شد.")


@api_view(["PATCH", "DELETE"])
@permission_classes([permissions.IsAuthenticated])
def board_column_detail(request, pk, column_id):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    board = _get_board(user, pk, ctx)
    if not board:
        return not_found_response("برد یافت نشد.")
    if not can_manage_board(user, board, ctx):
        return forbidden_response("ویرایش ستون در حیطهٔ اختیار شما نیست.")
    column = board.columns.filter(pk=column_id).first()
    if not column:
        return not_found_response("ستون یافت نشد.")

    if request.method == "DELETE":
        if column.cards.exists():
            return business_rule_error("ستون دارای کارت است؛ کارت‌ها را جابه‌جا یا حذف کنید.")
        column.delete()
        return success_response(data=_board_payload(board, user, ctx), message="ستون حذف شد.")

    data = request.data or {}
    if "name" in data:
        name = (data.get("name") or "").strip()
        if not name:
            return validation_error_response(message="نام ستون نمی‌تواند خالی باشد.")
        column.name = name[:100]
    if "is_done" in data:
        column.is_done = bool(data["is_done"])
    column.save()
    return success_response(data=_board_payload(board, user, ctx), message="ستون به‌روز شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def board_columns_reorder(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    board = _get_board(user, pk, ctx)
    if not board:
        return not_found_response("برد یافت نشد.")
    if not can_manage_board(user, board, ctx):
        return forbidden_response("تغییر ترتیب ستون‌ها در حیطهٔ اختیار شما نیست.")

    order = (request.data or {}).get("order")
    if not isinstance(order, list) or not order:
        return validation_error_response(message="ترتیب ستون‌ها را بفرستید.")

    columns = list(board.columns.all())
    by_id = {column.id: column for column in columns}
    ordered = []
    for raw in order:
        try:
            column_id = int(raw)
        except (TypeError, ValueError):
            continue
        column = by_id.get(column_id)
        if column is not None and column not in ordered:
            ordered.append(column)
    for column in columns:
        if column not in ordered:
            ordered.append(column)
    changed = []
    for index, column in enumerate(ordered):
        if column.position != index:
            column.position = index
            changed.append(column)
    if changed:
        BoardColumn.objects.bulk_update(changed, ["position"])
    return success_response(
        data=_board_payload(board, user, ctx), message="ترتیب ستون‌ها ذخیره شد."
    )


# ─────────────────────────────────────────────────────────────────────────────
# Cards
# ─────────────────────────────────────────────────────────────────────────────


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def board_cards(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    board = _get_board(user, pk, ctx)
    if not board:
        return not_found_response("برد یافت نشد.")

    data = request.data or {}
    title = (data.get("title") or "").strip()
    if not title:
        return validation_error_response(
            message="عنوان کارت الزامی است.", field_errors={"title": "عنوان کارت الزامی است."}
        )
    column = board.columns.filter(pk=data.get("column_id")).first()
    if column is None:
        column = board.columns.order_by("position", "id").first()
    if column is None:
        return business_rule_error("این برد هیچ ستونی ندارد؛ ابتدا ستون بسازید.")

    assignee = None
    if data.get("assignee_id"):
        assignee = User.objects.filter(
            pk=data["assignee_id"], company=user.company_id, is_active=True
        ).first()
        if assignee is None:
            return validation_error_response(message="مسئول کار معتبر نیست.")

    due_at = _parse_dt(data.get("due_at"))
    position = board.cards.filter(column=column, is_archived=False).count()
    card = BoardCard.objects.create(
        board=board,
        column=column,
        title=title[:250],
        description=(data.get("description") or "").strip(),
        priority=data.get("priority") if data.get("priority") in dict(BoardCard.PRIORITY_CHOICES) else "normal",
        assignee=assignee,
        created_by=user,
        due_at=due_at,
        due_at_jalali=(data.get("due_at_jalali") or "")[:10],
        position=position,
        time_estimate_minutes=data.get("time_estimate_minutes") or None,
    )
    _log(card, user, "created", "کارت ساخته شد")
    if assignee is not None:
        notify_card_assignment(card, user)
    return success_response(
        data=_card_payload(card, user, ctx, full=True), message="کارت ساخته شد."
    )


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([permissions.IsAuthenticated])
def card_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    card = _get_card(user, pk, ctx)
    if not card:
        return not_found_response("کارت یافت نشد.")
    can_manage = can_manage_board(user, card.board, ctx)
    can_edit = can_manage or card.created_by_id == user.id or card.assignee_id == user.id

    if request.method == "GET":
        return success_response(data=_card_payload(card, user, ctx, full=True))

    if not can_edit:
        return forbidden_response("ویرایش این کارت در حیطهٔ اختیار شما نیست.")

    if request.method == "DELETE":
        if not can_manage:
            return forbidden_response("حذف کارت فقط برای مدیر برد مجاز است.")
        card.is_archived = True
        card.save(update_fields=["is_archived"])
        _log(card, user, "archived", "کارت بایگانی شد")
        return success_response(message="کارت بایگانی شد.")

    data = request.data or {}
    if "title" in data:
        title = (data.get("title") or "").strip()
        if not title:
            return validation_error_response(message="عنوان کارت الزامی است.")
        card.title = title[:250]
    if "description" in data:
        card.description = (data.get("description") or "").strip()
    if "priority" in data and data["priority"] in dict(BoardCard.PRIORITY_CHOICES):
        card.priority = data["priority"]
    if "time_estimate_minutes" in data:
        value = data.get("time_estimate_minutes")
        card.time_estimate_minutes = int(value) if value not in (None, "") else None
    if "due_at" in data or "due_at_jalali" in data:
        card.due_at = _parse_dt(data.get("due_at"))
        card.due_at_jalali = (data.get("due_at_jalali") or "")[:10]
        card.reminder_sent_for = None
        card.overdue_reminded_at = None

    assignee_changed = False
    if "assignee_id" in data:
        new_id = data.get("assignee_id")
        if new_id:
            assignee = User.objects.filter(
                pk=new_id, company=user.company_id, is_active=True
            ).first()
            if assignee is None:
                return validation_error_response(message="مسئول کار معتبر نیست.")
        else:
            assignee = None
        assignee_changed = assignee is None or card.assignee_id != assignee.id
        card.assignee = assignee

    card.save()
    if assignee_changed and card.assignee is not None:
        notify_card_assignment(card, user)
        _log(card, user, "assigned", f"واگذار به {_user_label(card.assignee)}")
    return success_response(data=_card_payload(card, user, ctx, full=True), message="کارت ذخیره شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def card_move(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    card = _get_card(user, pk, ctx)
    if not card:
        return not_found_response("کارت یافت نشد.")

    data = request.data or {}
    column = card.board.columns.filter(pk=data.get("column_id")).first()
    if column is None:
        return validation_error_response(message="ستون مقصد معتبر نیست.")

    old_column = card.column
    with transaction.atomic():
        siblings = list(
            BoardCard.objects.filter(board=card.board, column=column, is_archived=False)
            .exclude(pk=card.pk)
            .order_by("position", "id")
        )
        try:
            index = int(data.get("position", len(siblings)))
        except (TypeError, ValueError):
            index = len(siblings)
        index = max(0, min(index, len(siblings)))
        card.column = column
        card.position = index
        ordered = siblings[:index] + [card] + siblings[index:]
        for pos, item in enumerate(ordered):
            if item.pk == card.pk:
                item.position = pos
                item.save(update_fields=["column", "position"])
            elif item.position != pos:
                item.position = pos
                item.save(update_fields=["position"])
        # ستون مبدأ: ترتیب فشرده شود
        for pos, item in enumerate(
            BoardCard.objects.filter(board=card.board, column=old_column, is_archived=False)
            .exclude(pk=card.pk)
            .order_by("position", "id")
        ):
            if item.position != pos:
                item.position = pos
                item.save(update_fields=["position"])

        _touch_completed(card, user)
        card.save()

    if old_column.pk != column.pk:
        _log(
            card,
            user,
            "moved",
            f"از «{old_column.name}» به «{column.name}»",
            {"from": old_column.pk, "to": column.pk},
        )
    return success_response(data=_card_payload(card, user, ctx, full=True), message="کارت جابه‌جا شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def card_comments(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    card = _get_card(user, pk, ctx)
    if not card:
        return not_found_response("کارت یافت نشد.")
    body = (request.data.get("body") or "").strip()
    if not body:
        return validation_error_response(message="متن نظر خالی است.")
    BoardCardComment.objects.create(card=card, author=user, body=body)
    _log(card, user, "commented", body[:120])
    return success_response(data=_card_payload(card, user, ctx, full=True), message="نظر ثبت شد.")


# ─────────────────────────────────────────────────────────────────────────────
# Time tracking
# ─────────────────────────────────────────────────────────────────────────────


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def card_timer_start(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    card = _get_card(user, pk, ctx)
    if not card:
        return not_found_response("کارت یافت نشد.")

    if BoardTimeEntry.objects.filter(card=card, user=user, ended_at__isnull=True).exists():
        return business_rule_error("یک تایمر باز برای این کارت دارید.")
    # فقط یک تایمر باز برای هر کاربر در کل سامانه
    for running in BoardTimeEntry.objects.filter(user=user, ended_at__isnull=True):
        running.ended_at = timezone.now()
        running.minutes = max(1, int((running.ended_at - running.started_at).total_seconds() // 60))
        running.save(update_fields=["ended_at", "minutes", "note"])

    BoardTimeEntry.objects.create(card=card, company=card.board.company, user=user)
    _log(card, user, "timer_started", "تایمر شروع شد")
    return success_response(data=_card_payload(card, user, ctx, full=True), message="تایمر شروع شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def card_timer_stop(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    card = _get_card(user, pk, ctx)
    if not card:
        return not_found_response("کارت یافت نشد.")

    entry = BoardTimeEntry.objects.filter(card=card, user=user, ended_at__isnull=True).first()
    if entry is None:
        return business_rule_error("تایمر بازی برای این کارت ندارید.")
    entry.ended_at = timezone.now()
    entry.minutes = max(1, int((entry.ended_at - entry.started_at).total_seconds() // 60))
    entry.save(update_fields=["ended_at", "minutes"])
    _log(card, user, "timer_stopped", f"{entry.minutes} دقیقه ثبت شد")
    return success_response(data=_card_payload(card, user, ctx, full=True), message="تایمر متوقف شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def card_time_entry(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    card = _get_card(user, pk, ctx)
    if not card:
        return not_found_response("کارت یافت نشد.")

    data = request.data or {}
    try:
        minutes = int(data.get("minutes"))
    except (TypeError, ValueError):
        return validation_error_response(
            message="مدت زمان (دقیقه) الزامی است.", field_errors={"minutes": "عدد دقیقه الزامی است."}
        )
    if minutes <= 0 or minutes > 24 * 60:
        return validation_error_response(message="مدت زمان باید بین ۱ دقیقه و ۲۴ ساعت باشد.")

    entry_date = data.get("spent_on")
    started_at = timezone.now()
    if entry_date:
        try:
            from datetime import date, datetime

            day = date.fromisoformat(str(entry_date)[:10])
            started_at = timezone.make_aware(datetime.combine(day, datetime.min.time()))
        except ValueError:
            started_at = timezone.now()

    BoardTimeEntry.objects.create(
        card=card,
        company=card.board.company,
        user=user,
        started_at=started_at,
        ended_at=started_at + timedelta(minutes=minutes),
        minutes=minutes,
        note=(data.get("note") or "")[:300],
        is_manual=True,
    )
    _log(card, user, "time_logged", f"{minutes} دقیقه ثبت دستی")
    return success_response(data=_card_payload(card, user, ctx, full=True), message="زمان ثبت شد.")


@api_view(["DELETE"])
@permission_classes([permissions.IsAuthenticated])
def time_entry_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    entry = (
        BoardTimeEntry.objects.select_related("card", "card__board")
        .filter(pk=pk, card__board__in=visible_boards(user, ctx))
        .first()
    )
    if entry is None:
        return not_found_response("ثبت زمان یافت نشد.")
    can_manage = can_manage_board(user, entry.card.board, ctx)
    if entry.user_id != user.id and not can_manage:
        return forbidden_response("حذف ثبت زمان دیگران مجاز نیست.")
    card = entry.card
    entry.delete()
    _log(card, user, "time_deleted", "ثبت زمان حذف شد")
    return success_response(message="ثبت زمان حذف شد.")


# ─────────────────────────────────────────────────────────────────────────────
# My tasks & time report
# ─────────────────────────────────────────────────────────────────────────────


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def my_tasks(request):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    cards = (
        BoardCard.objects.filter(
            assignee=user,
            is_archived=False,
            board__in=visible_boards(user, ctx),
        )
        .select_related("board", "column", "assignee", "created_by")
        .order_by("due_at", "-created_at")[:300]
    )
    return success_response(
        data=[
            {
                **_card_payload(card, user, ctx),
                "board_name": card.board.name,
                "column_name": card.column.name,
            }
            for card in cards
        ]
    )


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def board_report(request):
    """گزارش زمان: مجموع دقایق به تفکیک کاربر و کارت."""
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    ctx = _access_ctx(user)
    qs = BoardTimeEntry.objects.filter(card__board__in=visible_boards(user, ctx))

    board_id = request.query_params.get("board")
    if board_id:
        qs = qs.filter(card__board_id=board_id)
    start = _parse_dt(request.query_params.get("from"))
    end = _parse_dt(request.query_params.get("to"))
    if start:
        qs = qs.filter(started_at__gte=start)
    if end:
        qs = qs.filter(started_at__lte=end)
    if not ctx["full"]:
        managed_board_ids = [
            b.id for b in visible_boards(user, ctx) if can_manage_board(user, b, ctx)
        ]
        qs = qs.filter(Q(user=user) | Q(card__board_id__in=managed_board_ids))

    entries = list(qs.select_related("user", "card", "card__board"))
    by_user: dict[int, dict] = {}
    by_card: dict[int, dict] = {}
    total = 0
    for entry in entries:
        minutes = entry.duration_minutes()
        total += minutes
        row = by_user.setdefault(
            entry.user_id,
            {"user": entry.user_id, "user_name": _user_label(entry.user), "minutes": 0, "entries": 0},
        )
        row["minutes"] += minutes
        row["entries"] += 1
        card_row = by_card.setdefault(
            entry.card_id,
            {
                "card": entry.card_id,
                "title": entry.card.title,
                "board": entry.card.board_id,
                "board_name": entry.card.board.name,
                "minutes": 0,
            },
        )
        card_row["minutes"] += minutes
    return success_response(
        data={
            "total_minutes": total,
            "by_user": sorted(by_user.values(), key=lambda r: -r["minutes"]),
            "by_card": sorted(by_card.values(), key=lambda r: -r["minutes"])[:100],
        }
    )
