"""Office calendar and meetings: events, recurrence, invitations, minutes.

Events are stored once (master) and recurring occurrences are expanded when a
date range is read. Cancelling one occurrence is stored in
CalendarEventCancellation. Invitees are company users or external guests
(name + email); guests receive an email invitation when SMTP is configured.
"""

from __future__ import annotations

import calendar as pycalendar
import datetime as dt
import logging

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework import permissions
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.models import User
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
    BoardColumn,
    CalendarEvent,
    CalendarEventAttendee,
    CalendarEventCancellation,
    CalendarEventReminderLog,
    MeetingDecision,
    MeetingMinutes,
    TaskBoard,
)
from .orbit import send_orbit_message
from .services import can_manage_all_correspondence, notify

_OFFICE_PERM = RequireModule.for_module("office")()
logger = logging.getLogger(__name__)


def _gate(request):
    if not _OFFICE_PERM.has_permission(request, None):
        return forbidden_response("Module 'office' is not enabled")
    if not request.user.company_id:
        return forbidden_response("User is not attached to a company")
    return None


def _user_label(user) -> str:
    if not user:
        return ""
    return user.get_full_name() or user.username


def _parse_dt(value):
    if not value:
        return None
    if isinstance(value, dt.datetime):
        parsed = value
    else:
        parsed = parse_datetime(str(value))
    if parsed is None:
        try:
            date_val = parse_date(str(value)[:10])
        except ValueError:
            date_val = None
        if date_val is None:
            return None
        parsed = dt.datetime.combine(date_val, dt.time(0, 0))
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed


def _parse_date(value):
    if not value:
        return None
    if isinstance(value, dt.date) and not isinstance(value, dt.datetime):
        return value
    try:
        return parse_date(str(value)[:10])
    except ValueError:
        return None


def _add_months(moment: dt.datetime, months: int) -> dt.datetime:
    local = timezone.localtime(moment)
    month_index = local.month - 1 + months
    year = local.year + month_index // 12
    month = month_index % 12 + 1
    day = min(local.day, pycalendar.monthrange(year, month)[1])
    return local.replace(year=year, month=month, day=day)


def _occurrences(event: CalendarEvent, range_start: dt.datetime, range_end: dt.datetime):
    """Yield (starts_at, ends_at, local_date) occurrences overlapping the range."""
    if event.status != "active":
        return
    start = event.starts_at
    end = event.ends_at
    duration = end - start
    cancelled = set(event.cancellations.values_list("occurrence_date", flat=True))
    until = event.recurrence_until

    def overlaps(occ_start):
        occ_end = occ_start + duration
        return occ_start < range_end and occ_end > range_start

    if event.recurrence == "none":
        if overlaps(start):
            local_date = timezone.localtime(start).date()
            if local_date not in cancelled:
                yield start, end, local_date
        return

    index = 0
    while True:
        if event.recurrence == "daily":
            occ_start = start + dt.timedelta(days=index)
        elif event.recurrence == "weekly":
            occ_start = start + dt.timedelta(weeks=index)
        elif event.recurrence == "monthly":
            occ_start = _add_months(start, index)
        else:
            return
        local_date = timezone.localtime(occ_start).date()
        if until and local_date > until:
            return
        if occ_start >= range_end:
            return
        if overlaps(occ_start) and local_date not in cancelled:
            yield occ_start, occ_start + duration, local_date
        index += 1
        if index > 3700:  # safety cap (about 10 years of daily occurrences)
            return


def _visible_events_qs(user):
    qs = CalendarEvent.objects.filter(company=user.company, is_deleted=False)
    if can_manage_all_correspondence(user):
        return qs
    return qs.filter(Q(created_by=user) | Q(attendees__user=user)).distinct()


def _can_manage_event(user, event) -> bool:
    return bool(
        event.company_id == getattr(user.company, "id", None)
        and (event.created_by_id == user.id or can_manage_all_correspondence(user))
    )


def _attendee_payload(attendee: CalendarEventAttendee, viewer) -> dict:
    return {
        "id": attendee.id,
        "user_id": attendee.user_id,
        "name": attendee.display_name,
        "email": attendee.user.email if attendee.user_id else attendee.guest_email,
        "is_guest": attendee.is_guest,
        "is_organizer": attendee.is_organizer,
        "response": attendee.response,
        "response_display": attendee.get_response_display(),
        "responded_at": attendee.responded_at,
    }


def _event_payload(event: CalendarEvent, viewer, occurrence=None) -> dict:
    occ_start, occ_end, local_date = occurrence or (
        event.starts_at, event.ends_at, timezone.localtime(event.starts_at).date()
    )
    attendees = list(event.attendees.select_related("user").all())
    mine = next((a for a in attendees if a.user_id == viewer.id), None)
    has_minutes = MeetingMinutes.objects.filter(event=event).exists()
    return {
        "id": event.id,
        "event_id": event.id,
        "occurrence_date": local_date.isoformat(),
        "starts_at": occ_start,
        "ends_at": occ_end,
        "all_day": event.all_day,
        "title": event.title,
        "description": event.description,
        "event_type": event.event_type,
        "event_type_display": event.get_event_type_display(),
        "location": event.location,
        "status": event.status,
        "recurrence": event.recurrence,
        "recurrence_display": event.get_recurrence_display(),
        "recurrence_until": event.recurrence_until,
        "organizer": _user_label(event.created_by),
        "created_by": event.created_by_id,
        "my_response": mine.response if mine else None,
        "my_attendee_id": mine.id if mine else None,
        "can_manage": _can_manage_event(viewer, event),
        "attendees": [_attendee_payload(a, viewer) for a in attendees],
        "has_minutes": has_minutes,
        "is_recurring": event.recurrence != "none",
    }


def _notify_in_app(user, title, message, event):
    if user is None or user.company_id != event.company_id:
        return
    from apps.dashboards.models import Notification

    return Notification.objects.create(
        recipient=user,
        notification_type="system",
        title=title,
        message=message,
        target_type="office_calendar_event",
        target_id=str(event.id),
    )


def send_calendar_email(email: str, subject: str, message: str, *, kind: str = "event", event_id=None) -> dict:
    """Deliver one calendar email and return a result record.

    Never raises: a missing SMTP host or an SMTP error is recorded as
    skipped/failed with a clear reason, so the event action still succeeds.
    """
    result = {
        "email": email,
        "kind": kind,
        "event_id": event_id,
        "status": "skipped",
        "error": "",
    }
    if not email:
        result["error"] = "email address is empty"
        logger.debug(
            "office.calendar.email_skipped kind=%s event=%s reason=%s",
            kind, event_id, result["error"],
        )
        return result
    host = getattr(settings, "EMAIL_HOST", "") or ""
    if not host:
        result["error"] = "SMTP is not configured (EMAIL_HOST is empty)"
        logger.warning(
            "office.calendar.email_skipped kind=%s event=%s to=%s reason=%s",
            kind, event_id, email, result["error"],
        )
        return result
    try:
        sent = send_mail(
            subject,
            message,
            getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@nexivo.local"),
            [email],
            fail_silently=False,
        )
    except Exception as exc:  # noqa: BLE001 — a broken mail channel must not stop office work
        result["status"] = "failed"
        result["error"] = f"{type(exc).__name__}: {exc}"
        logger.warning(
            "office.calendar.email_failed kind=%s event=%s to=%s error=%s",
            kind, event_id, email, result["error"],
        )
        return result
    if sent:
        result["status"] = "sent"
    else:
        result["status"] = "failed"
        result["error"] = "mail backend accepted the message but reported no delivery"
        logger.warning(
            "office.calendar.email_failed kind=%s event=%s to=%s error=%s",
            kind, event_id, email, result["error"],
        )
    return result


def _deliver_to_attendee(event, actor, attendee, title, message, *, email_guests=True, email_kind="invitation"):
    if attendee.user_id:
        _notify_in_app(attendee.user, title, message, event)
        if getattr(actor, "id", None) != attendee.user_id:
            send_orbit_message(actor, attendee.user, f"{title}\n{message}")
        return None
    if email_guests and attendee.guest_email:
        return send_calendar_email(
            attendee.guest_email, title, message, kind=email_kind, event_id=event.id,
        )
    return None


def _notify_event_change(event, actor, title, message, *, exclude_user_id=None, email_kind="cancellation"):
    actor_id = getattr(actor, "id", None)
    results = []
    for attendee in event.attendees.select_related("user").all():
        if attendee.user_id and attendee.user_id == actor_id:
            continue
        if exclude_user_id and attendee.user_id == exclude_user_id:
            continue
        result = _deliver_to_attendee(event, actor, attendee, title, message, email_kind=email_kind)
        if result:
            results.append(result)
    return results


def _attendees_summary(attendees) -> str:
    names = [a.display_name for a in attendees if a.display_name]
    return "، ".join(names)


def _event_when(event, occurrence_start=None) -> str:
    start = occurrence_start or event.starts_at
    local = timezone.localtime(start)
    if event.all_day:
        return local.strftime("%Y-%m-%d (تمام‌روز)")
    return local.strftime("%Y-%m-%d %H:%M")


def _parse_attendees(data, company):
    """Validate and normalize attendee_ids + guests. Returns (users, guests, error)."""
    user_ids = data.get("attendee_ids") or []
    if not isinstance(user_ids, list):
        return None, None, "فهرست دعوت‌شدگان نامعتبر است."
    normalized_ids = []
    for item in user_ids:
        try:
            uid = int(item)
        except (TypeError, ValueError):
            return None, None, "شناسهٔ کاربر دعوت‌شده نامعتبر است."
        if uid not in normalized_ids:
            normalized_ids.append(uid)
    if normalized_ids:
        users = list(
            User.objects.filter(pk__in=normalized_ids, company=company, is_active=True)
            .select_related("company")
        )
        if len(users) != len(normalized_ids):
            return None, None, "کاربر دعوت‌شده در این شرکت فعال نیست."
        users_by_id = {u.id: u for u in users}
        users = [users_by_id[uid] for uid in normalized_ids]
    else:
        users = []

    raw_guests = data.get("guests") or []
    if not isinstance(raw_guests, list):
        return None, None, "فهرست مهمانان نامعتبر است."
    guests = []
    seen_emails = set()
    for item in raw_guests:
        if not isinstance(item, dict):
            return None, None, "اطلاعات مهمان نامعتبر است."
        name = str(item.get("name") or item.get("guest_name") or "").strip()
        email = str(item.get("email") or item.get("guest_email") or "").strip().lower()
        if not name or not email:
            return None, None, "برای مهمان بیرونی نام و ایمیل لازم است."
        if "@" not in email or "." not in email.split("@")[-1]:
            return None, None, "ایمیل مهمان معتبر نیست."
        if email in seen_emails:
            continue
        seen_emails.add(email)
        guests.append((name[:200], email[:254]))
    return users, guests, None


def _replace_attendees(event, creator, users, guests):
    keep_user_ids = {creator.id} | {u.id for u in users}
    existing = list(event.attendees.select_related("user").all())
    added = []
    for attendee in existing:
        if attendee.user_id and attendee.user_id not in keep_user_ids:
            attendee.delete()
        elif attendee.is_guest:
            email = attendee.guest_email.lower()
            if email not in {g[1] for g in guests}:
                attendee.delete()
    existing_users = {a.user_id for a in event.attendees.filter(user__isnull=False)}
    existing_guests = {a.guest_email.lower() for a in event.attendees.filter(user__isnull=True)}
    if creator.id not in existing_users:
        organizer, _created = CalendarEventAttendee.objects.get_or_create(
            event=event, user=creator,
            defaults={"is_organizer": True, "response": "accepted"},
        )
        if not organizer.is_organizer:
            organizer.is_organizer = True
            organizer.response = "accepted"
            organizer.save(update_fields=["is_organizer", "response"])
    for user in users:
        if user.id not in existing_users:
            added.append(CalendarEventAttendee.objects.create(event=event, user=user))
    for name, email in guests:
        if email not in existing_guests:
            added.append(CalendarEventAttendee.objects.create(
                event=event, user=None, guest_name=name, guest_email=email,
            ))
    return added


def _conflicts(company, users, starts_at, ends_at, exclude_event_id=None):
    """Find overlapping events for the given users."""
    if not users:
        return []
    conflicts = []
    qs = CalendarEvent.objects.filter(
        company=company, status="active", is_deleted=False,
    ).exclude(pk=exclude_event_id).filter(
        Q(created_by__in=users) | Q(attendees__user__in=users)
    ).distinct().select_related("created_by").prefetch_related("attendees__user", "cancellations")
    for event in qs:
        if event.recurrence == "none" and (
            event.starts_at >= ends_at or event.ends_at <= starts_at
        ):
            continue
        participant_ids = {event.created_by_id} | {a.user_id for a in event.attendees.all() if a.user_id}
        hit_users = sorted(participant_ids & {u.id for u in users})
        if not hit_users:
            continue
        for occ_start, occ_end, _date in _occurrences(event, starts_at, ends_at):
            if occ_start < ends_at and occ_end > starts_at:
                conflicts.append({
                    "event_id": event.id,
                    "title": event.title,
                    "starts_at": occ_start,
                    "ends_at": occ_end,
                    "user_ids": hit_users,
                })
                break
    return conflicts


def _conflict_response(conflicts):
    return Response(
        {
            "success": False,
            "message": "برای برخی دعوت‌شدگان در این بازه رویداد دیگری وجود دارد.",
            "data": {"conflicts": conflicts},
            "errors": [],
        },
        status=409,
    )


def _meeting_minutes_payload(minutes: MeetingMinutes, event, viewer) -> dict:
    decisions = list(minutes.decisions.select_related("assignee", "board_card", "board_card__board", "board_card__column"))
    return {
        "event_id": event.id,
        "agenda": minutes.agenda,
        "minutes": minutes.minutes,
        "updated_at": minutes.updated_at,
        "can_edit": _can_manage_event(viewer, event),
        "decisions": [_decision_payload(d) for d in decisions],
    }


def _decision_payload(decision: MeetingDecision) -> dict:
    card = decision.board_card
    return {
        "id": decision.id,
        "title": decision.title,
        "description": decision.description,
        "assignee_id": decision.assignee_id,
        "assignee_name": _user_label(decision.assignee) if decision.assignee_id else "",
        "due_date": decision.due_date,
        "due_date_jalali": decision.due_date_jalali,
        "board_card": (
            {
                "id": card.id,
                "title": card.title,
                "board_id": card.board_id,
                "board_name": card.board.name,
                "column_id": card.column_id,
                "column_name": card.column.name,
            }
            if card else None
        ),
        "created_at": decision.created_at,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Events
# ─────────────────────────────────────────────────────────────────────────────


@api_view(["GET", "POST"])
@permission_classes([permissions.IsAuthenticated])
def calendar_events(request):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user

    if request.method == "GET":
        now = timezone.now()
        range_start = _parse_dt(request.query_params.get("from")) or now - dt.timedelta(days=30)
        raw_to = request.query_params.get("to")
        range_end = _parse_dt(raw_to) if raw_to else now + dt.timedelta(days=60)
        if raw_to and len(str(raw_to)) <= 10:
            range_end = range_end + dt.timedelta(days=1)
        if range_end <= range_start:
            return validation_error_response("بازهٔ زمانی نامعتبر است.")
        qs = _visible_events_qs(user).select_related("created_by").prefetch_related(
            "attendees__user", "cancellations", "minutes__decisions",
        )
        event_type = (request.query_params.get("type") or "").strip()
        if event_type:
            qs = qs.filter(event_type=event_type)
        items = []
        for event in qs:
            for occurrence in _occurrences(event, range_start, range_end):
                items.append(_event_payload(event, user, occurrence))
        items.sort(key=lambda item: (item["starts_at"], item["id"]))
        return success_response(data=items)

    data = request.data if isinstance(request.data, dict) else {}
    title = (data.get("title") or "").strip()
    if not title:
        return validation_error_response("عنوان رویداد الزامی است.", field_errors={"title": "عنوان الزامی است"})
    starts_at = _parse_dt(data.get("starts_at"))
    ends_at = _parse_dt(data.get("ends_at"))
    if starts_at is None or ends_at is None:
        return validation_error_response("زمان شروع و پایان الزامی است.")
    if ends_at <= starts_at:
        return validation_error_response("زمان پایان باید بعد از شروع باشد.")
    event_type = data.get("event_type") or "meeting"
    if event_type not in dict(CalendarEvent.EVENT_TYPE_CHOICES):
        return validation_error_response("نوع رویداد نامعتبر است.")
    recurrence = data.get("recurrence") or "none"
    if recurrence not in dict(CalendarEvent.RECURRENCE_CHOICES):
        return validation_error_response("نوع تکرار نامعتبر است.")
    recurrence_until = _parse_date(data.get("recurrence_until"))
    if recurrence != "none" and recurrence_until is None:
        return validation_error_response("برای رویداد تکرارشونده تاریخ پایان تکرار لازم است.")
    if recurrence_until and recurrence_until < timezone.localtime(starts_at).date():
        return validation_error_response("تاریخ پایان تکرار نمی‌تواند قبل از شروع رویداد باشد.")

    users, guests, error = _parse_attendees(data, user.company)
    if error:
        return validation_error_response(error)

    conflicts = _conflicts(
        user.company, [user, *users], starts_at, ends_at,
    )
    if conflicts and not data.get("force"):
        return _conflict_response(conflicts)

    with transaction.atomic():
        event = CalendarEvent.objects.create(
            company=user.company,
            title=title[:250],
            description=(data.get("description") or "").strip(),
            event_type=event_type,
            starts_at=starts_at,
            ends_at=ends_at,
            all_day=bool(data.get("all_day")),
            location=(data.get("location") or "").strip()[:250],
            recurrence=recurrence,
            recurrence_until=recurrence_until,
            created_by=user,
            updated_by=user,
        )
        CalendarEventAttendee.objects.create(
            event=event, user=user, is_organizer=True, response="accepted",
        )
        _replace_attendees(event, user, users, guests)
    if event.event_type == "meeting":
        MeetingMinutes.objects.create(event=event)

    # Invitations: one notification per attendee (guests get email).
    invitees = list(event.attendees.select_related("user").exclude(user=user))
    when = _event_when(event)
    email_delivery = []
    for attendee in invitees:
        message = f"«{title}» در زمان {when} — دعوت‌کننده: {_user_label(user)}."
        if event.location:
            message += f" مکان: {event.location}."
        result = _deliver_to_attendee(
            event, user, attendee, "دعوت به رویداد", message, email_kind="invitation",
        )
        if result:
            email_delivery.append(result)

    event = CalendarEvent.objects.select_related("created_by").prefetch_related(
        "attendees__user", "cancellations", "minutes__decisions",
    ).get(pk=event.pk)
    payload = _event_payload(event, user)
    payload["email_delivery"] = email_delivery
    return success_response(
        data=payload,
        message="رویداد ساخته شد.",
        http_status_code=201,
    )


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([permissions.IsAuthenticated])
def calendar_event_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    event = CalendarEvent.objects.filter(
        pk=pk, company=user.company, is_deleted=False,
    ).select_related("created_by").prefetch_related(
        "attendees__user", "cancellations", "minutes__decisions",
    ).first()
    if event is None:
        return not_found_response("رویداد یافت نشد.")
    allowed = event.created_by_id == user.id or bool(
        event.attendees.filter(user=user).exists()
    ) or can_manage_all_correspondence(user)
    if not allowed:
        return not_found_response("رویداد یافت نشد.")

    if request.method == "GET":
        return success_response(data=_event_payload(event, user))

    if not _can_manage_event(user, event):
        return forbidden_response("فقط سازنده یا مدیر می‌تواند رویداد را تغییر دهد.")

    if request.method == "DELETE":
        email_delivery = []
        if event.status != "cancelled":
            event.status = "cancelled"
            event.updated_by = user
            event.save(update_fields=["status", "updated_by", "updated_at"])
            email_delivery = _notify_event_change(
                event, user, "لغو رویداد",
                f"رویداد «{event.title}» در زمان {_event_when(event)} لغو شد.",
                email_kind="cancellation",
            )
        return success_response(
            data={"email_delivery": email_delivery}, message="رویداد لغو شد.",
        )

    data = request.data if isinstance(request.data, dict) else {}
    changed_fields = []
    if "title" in data:
        title = (data.get("title") or "").strip()
        if not title:
            return validation_error_response("عنوان رویداد الزامی است.")
        event.title = title[:250]
        changed_fields.append("title")
    if "description" in data:
        event.description = (data.get("description") or "").strip()
        changed_fields.append("description")
    if "location" in data:
        event.location = (data.get("location") or "").strip()[:250]
        changed_fields.append("location")
    if "event_type" in data:
        if data["event_type"] not in dict(CalendarEvent.EVENT_TYPE_CHOICES):
            return validation_error_response("نوع رویداد نامعتبر است.")
        event.event_type = data["event_type"]
        changed_fields.append("event_type")
    if "all_day" in data:
        event.all_day = bool(data["all_day"])
        changed_fields.append("all_day")
    new_start = _parse_dt(data.get("starts_at")) if "starts_at" in data else event.starts_at
    new_end = _parse_dt(data.get("ends_at")) if "ends_at" in data else event.ends_at
    if new_start is None or new_end is None or new_end <= new_start:
        return validation_error_response("زمان شروع و پایان نامعتبر است.")
    time_changed = new_start != event.starts_at or new_end != event.ends_at
    if "starts_at" in data:
        event.starts_at = new_start
        changed_fields.append("starts_at")
    if "ends_at" in data:
        event.ends_at = new_end
        changed_fields.append("ends_at")
    if "recurrence" in data:
        if data["recurrence"] not in dict(CalendarEvent.RECURRENCE_CHOICES):
            return validation_error_response("نوع تکرار نامعتبر است.")
        event.recurrence = data["recurrence"]
        changed_fields.append("recurrence")
    if "recurrence_until" in data:
        until = _parse_date(data.get("recurrence_until"))
        if event.recurrence != "none" and until is None:
            return validation_error_response("برای رویداد تکرارشونده تاریخ پایان تکرار لازم است.")
        event.recurrence_until = until
        changed_fields.append("recurrence_until")
    if event.recurrence == "none":
        event.recurrence_until = None
    elif event.recurrence_until is None:
        return validation_error_response("برای رویداد تکرارشونده تاریخ پایان تکرار لازم است.")

    users = guests = None
    attendees_changed = "attendee_ids" in data or "guests" in data
    if attendees_changed:
        users, guests, error = _parse_attendees(data, user.company)
        if error:
            return validation_error_response(error)
        if "attendee_ids" not in data:
            users = [
                a.user for a in event.attendees.select_related("user")
                if a.user_id and a.user_id != user.id
            ]
        if "guests" not in data:
            guests = [
                (a.guest_name, a.guest_email.lower())
                for a in event.attendees.filter(user__isnull=True)
                if a.guest_email
            ]
    if time_changed:
        check_users = [user]
        if users is not None:
            check_users.extend(users)
        else:
            check_users.extend(
                a.user for a in event.attendees.select_related("user") if a.user_id
            )
        deduped = list({u.id: u for u in check_users if u}.values())
        conflicts = _conflicts(user.company, deduped, event.starts_at, event.ends_at, exclude_event_id=event.pk)
        if conflicts and not data.get("force"):
            return _conflict_response(conflicts)

    with transaction.atomic():
        event.updated_by = user
        event.save()
        added = _replace_attendees(event, user, users, guests) if attendees_changed else []
    if "event_type" in data and event.event_type == "meeting":
        MeetingMinutes.objects.get_or_create(event=event)
    if time_changed:
        _notify_event_change(
            event, user, "تغییر زمان رویداد",
            f"زمان رویداد «{event.title}» به {_event_when(event)} تغییر کرد.",
            exclude_user_id=user.id,
        )
    else:
        for attendee in added:
            _deliver_to_attendee(
                event, user, attendee, "دعوت به رویداد",
                f"«{event.title}» در زمان {_event_when(event)} — دعوت‌کننده: {_user_label(user)}.",
            )
    event = CalendarEvent.objects.select_related("created_by").prefetch_related(
        "attendees__user", "cancellations", "minutes__decisions",
    ).get(pk=event.pk)
    return success_response(data=_event_payload(event, user), message="رویداد به‌روزرسانی شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def calendar_event_respond(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    event = CalendarEvent.objects.filter(pk=pk, company=user.company, is_deleted=False).first()
    if event is None:
        return not_found_response("رویداد یافت نشد.")
    attendee = CalendarEventAttendee.objects.filter(event=event, user=user).first()
    if attendee is None:
        return forbidden_response("شما دعوت‌شدهٔ این رویداد نیستید.")
    response_value = (request.data or {}).get("response")
    if response_value not in ("accepted", "declined", "tentative", "pending"):
        return validation_error_response("پاسخ نامعتبر است.")
    attendee.response = response_value
    attendee.responded_at = timezone.now()
    attendee.save(update_fields=["response", "responded_at"])
    return success_response(
        data=_attendee_payload(attendee, user),
        message="پاسخ شما ثبت شد.",
    )


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def calendar_event_cancel_occurrence(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    event = CalendarEvent.objects.filter(pk=pk, company=user.company, is_deleted=False).first()
    if event is None:
        return not_found_response("رویداد یافت نشد.")
    if not _can_manage_event(user, event):
        return forbidden_response("فقط سازنده یا مدیر می‌تواند رخداد را لغو کند.")
    data = request.data if isinstance(request.data, dict) else {}
    if event.recurrence == "none":
        event.status = "cancelled"
        event.updated_by = user
        event.save(update_fields=["status", "updated_by", "updated_at"])
        email_delivery = _notify_event_change(
            event, user, "لغو رویداد",
            f"رویداد «{event.title}» در زمان {_event_when(event)} لغو شد.",
            email_kind="cancellation",
        )
        return success_response(
            data={"email_delivery": email_delivery}, message="رویداد لغو شد.",
        )
    occurrence_date = _parse_date(data.get("occurrence_date"))
    if occurrence_date is None:
        return validation_error_response("تاریخ رخداد برای لغو الزامی است.")
    _, created = CalendarEventCancellation.objects.get_or_create(
        event=event,
        occurrence_date=occurrence_date,
        defaults={"created_by": user},
    )
    email_delivery = []
    if created:
        email_delivery = _notify_event_change(
            event, user, "لغو یک رخداد تکرارشونده",
            f"رخداد «{event.title}» در تاریخ {occurrence_date.isoformat()} لغو شد.",
            email_kind="cancellation",
        )
    return success_response(
        data={"email_delivery": email_delivery}, message="رخداد لغو شد.",
    )


# ─────────────────────────────────────────────────────────────────────────────
# Meeting minutes and decisions
# ─────────────────────────────────────────────────────────────────────────────


def _meeting_event(user, event_id):
    event = CalendarEvent.objects.filter(
        pk=event_id, company=user.company, is_deleted=False,
    ).select_related("created_by").first()
    if event is None:
        return None, not_found_response("جلسه یافت نشد.")
    allowed = event.created_by_id == user.id or bool(
        event.attendees.filter(user=user).exists()
    ) or can_manage_all_correspondence(user)
    if not allowed:
        return None, not_found_response("جلسه یافت نشد.")
    if event.event_type != "meeting":
        return None, business_rule_error("صورت‌جلسه فقط برای رویداد از نوع جلسه است.")
    return event, None


@api_view(["GET", "PUT", "PATCH"])
@permission_classes([permissions.IsAuthenticated])
def meeting_minutes(request, event_id):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    event, error = _meeting_event(user, event_id)
    if error:
        return error
    minutes, _created = MeetingMinutes.objects.get_or_create(event=event)
    if request.method == "GET":
        return success_response(data=_meeting_minutes_payload(minutes, event, user))
    if not _can_manage_event(user, event):
        return forbidden_response("فقط سازنده یا مدیر می‌تواند صورت‌جلسه را ویرایش کند.")
    data = request.data if isinstance(request.data, dict) else {}
    changed = []
    if "agenda" in data:
        minutes.agenda = str(data.get("agenda") or "")
        changed.append("agenda")
    if "minutes" in data:
        minutes.minutes = str(data.get("minutes") or "")
        changed.append("minutes")
    if changed:
        minutes.updated_by = user
        minutes.save()
    return success_response(
        data=_meeting_minutes_payload(minutes, event, user),
        message="صورت‌جلسه ذخیره شد.",
    )


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def meeting_decisions(request, event_id):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    event, error = _meeting_event(user, event_id)
    if error:
        return error
    if not _can_manage_event(user, event):
        return forbidden_response("فقط سازنده یا مدیر می‌تواند مصوبه اضافه کند.")
    data = request.data if isinstance(request.data, dict) else {}
    title = (data.get("title") or "").strip()
    if not title:
        return validation_error_response("عنوان مصوبه الزامی است.", field_errors={"title": "عنوان الزامی است"})
    assignee = None
    if data.get("assignee_id"):
        assignee = User.objects.filter(
            pk=data["assignee_id"], company=user.company, is_active=True,
        ).first()
        if assignee is None:
            return validation_error_response("مسئول پیگیری معتبر نیست.")
    minutes, _created = MeetingMinutes.objects.get_or_create(event=event)
    due_date = _parse_date(data.get("due_date"))
    decision = MeetingDecision.objects.create(
        minutes=minutes,
        title=title[:250],
        description=(data.get("description") or "").strip(),
        assignee=assignee,
        due_date=due_date,
        due_date_jalali=(data.get("due_date_jalali") or "")[:10],
        created_by=user,
    )
    return success_response(
        data=_decision_payload(decision), message="مصوبه ثبت شد.", http_status_code=201,
    )


@api_view(["PATCH", "DELETE"])
@permission_classes([permissions.IsAuthenticated])
def meeting_decision_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    decision = MeetingDecision.objects.filter(
        pk=pk, minutes__event__company=user.company, minutes__event__is_deleted=False,
    ).select_related("minutes__event", "assignee", "board_card", "board_card__board", "board_card__column").first()
    if decision is None:
        return not_found_response("مصوبه یافت نشد.")
    event = decision.minutes.event
    allowed = event.created_by_id == user.id or bool(
        event.attendees.filter(user=user).exists()
    ) or can_manage_all_correspondence(user)
    if not allowed:
        return not_found_response("مصوبه یافت نشد.")
    if not _can_manage_event(user, event):
        return forbidden_response("فقط سازنده یا مدیر می‌تواند مصوبه را تغییر دهد.")
    if request.method == "DELETE":
        decision.delete()
        return success_response(data=None, message="مصوبه حذف شد.")
    data = request.data if isinstance(request.data, dict) else {}
    if "title" in data:
        title = (data.get("title") or "").strip()
        if not title:
            return validation_error_response("عنوان مصوبه الزامی است.")
        decision.title = title[:250]
    if "description" in data:
        decision.description = (data.get("description") or "").strip()
    if "assignee_id" in data:
        if data.get("assignee_id"):
            assignee = User.objects.filter(
                pk=data["assignee_id"], company=user.company, is_active=True,
            ).first()
            if assignee is None:
                return validation_error_response("مسئول پیگیری معتبر نیست.")
            decision.assignee = assignee
        else:
            decision.assignee = None
    if "due_date" in data:
        decision.due_date = _parse_date(data.get("due_date"))
    if "due_date_jalali" in data:
        decision.due_date_jalali = (data.get("due_date_jalali") or "")[:10]
    decision.save()
    decision = MeetingDecision.objects.select_related(
        "assignee", "board_card", "board_card__board", "board_card__column",
    ).get(pk=decision.pk)
    return success_response(data=_decision_payload(decision), message="مصوبه به‌روزرسانی شد.")


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def meeting_decision_to_task(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    decision = MeetingDecision.objects.filter(
        pk=pk, minutes__event__company=user.company, minutes__event__is_deleted=False,
    ).select_related("minutes__event", "assignee", "board_card").first()
    if decision is None:
        return not_found_response("مصوبه یافت نشد.")
    event = decision.minutes.event
    allowed = event.created_by_id == user.id or bool(
        event.attendees.filter(user=user).exists()
    ) or can_manage_all_correspondence(user)
    if not allowed:
        return not_found_response("مصوبه یافت نشد.")
    if not _can_manage_event(user, event):
        return forbidden_response("فقط سازنده یا مدیر می‌تواند مصوبه را به وظیفه تبدیل کند.")
    if decision.board_card_id:
        return business_rule_error("این مصوبه قبلاً به کارت برد تبدیل شده است.")
    data = request.data if isinstance(request.data, dict) else {}
    board = TaskBoard.objects.filter(
        pk=data.get("board_id"), company=user.company, is_active=True,
    ).first()
    if board is None:
        return validation_error_response("برد انتخاب‌شده معتبر نیست.")
    column = None
    if data.get("column_id"):
        column = BoardColumn.objects.filter(pk=data["column_id"], board=board).first()
    if column is None:
        column = board.columns.order_by("position", "id").first()
    if column is None:
        return business_rule_error("این برد هیچ ستونی ندارد؛ ابتدا ستون بسازید.")
    if decision.assignee_id and decision.assignee.company_id != user.company_id:
        return validation_error_response("مسئول پیگیری معتبر نیست.")
    due_at = None
    if decision.due_date:
        due_at = timezone.make_aware(
            dt.datetime.combine(decision.due_date, dt.time(23, 59)),
            timezone.get_current_timezone(),
        )
    card = BoardCard.objects.create(
        board=board,
        column=column,
        title=decision.title[:250],
        description=(
            decision.description
            or f"مصوبهٔ جلسه «{event.title}»"
        ),
        priority="normal",
        assignee=decision.assignee,
        created_by=user,
        due_at=due_at,
        due_at_jalali=decision.due_date_jalali,
        position=board.cards.filter(column=column, is_archived=False).count(),
    )
    decision.board_card = card
    decision.save(update_fields=["board_card", "updated_at"])
    if decision.assignee_id:
        from .boards import notify_card_assignment

        notify_card_assignment(card, user)
    decision = MeetingDecision.objects.select_related(
        "assignee", "board_card", "board_card__board", "board_card__column",
    ).get(pk=decision.pk)
    return success_response(
        data=_decision_payload(decision), message="مصوبه به کارت برد تبدیل شد.",
    )


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def calendar_meta(request):
    gate = _gate(request)
    if gate:
        return gate
    user = request.user
    users = (
        User.objects.filter(company=user.company, is_active=True)
        .select_related("division", "team")
        .order_by("first_name", "last_name", "username")[:1000]
    )
    boards = TaskBoard.objects.filter(company=user.company, is_active=True).prefetch_related("columns")
    return success_response(data={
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
        "event_types": [{"value": k, "label": v} for k, v in CalendarEvent.EVENT_TYPE_CHOICES],
        "recurrences": [{"value": k, "label": v} for k, v in CalendarEvent.RECURRENCE_CHOICES],
        "responses": [{"value": k, "label": v} for k, v in CalendarEventAttendee.RESPONSE_CHOICES],
        "boards": [
            {
                "id": b.id,
                "name": b.name,
                "columns": [{"id": c.id, "name": c.name} for c in b.columns.all()],
            }
            for b in boards
        ],
    })


# ─────────────────────────────────────────────────────────────────────────────
# Reminders
# ─────────────────────────────────────────────────────────────────────────────


def deliver_event_reminder(event, occurrence_start, kind, recipients, actor):
    """Send one reminder for an occurrence through in-app, email and Orbit."""
    when = _event_when(event, occurrence_start)
    if kind == "24h":
        lead = "۲۴ ساعت دیگر"
    else:
        lead = "۱ ساعت دیگر"
    title = "یادآوری رویداد"
    message = f"رویداد «{event.title}» {lead} برگزار می‌شود — {when}."
    if event.location:
        message += f" مکان: {event.location}."
    sender = actor or event.created_by
    for user in recipients:
        if user is None or not user.is_active:
            continue
        if user.company_id != event.company_id:
            continue
        _notify_in_app(user, title, message, event)
        send_calendar_email(
            getattr(user, "email", ""), title, message,
            kind=f"reminder_{kind}", event_id=event.id,
        )
        if sender is None or user.id != sender.id:
            send_orbit_message(sender, user, f"{title}\n{message}")
    guests = event.attendees.filter(user__isnull=True).exclude(guest_email="")
    for guest in guests:
        send_calendar_email(
            guest.guest_email, title, message,
            kind=f"reminder_{kind}", event_id=event.id,
        )


def event_recipients(event):
    """Organizer and invited company users (active members of the company)."""
    recipients = []
    seen = set()
    user_ids = set(
        event.attendees.filter(user__isnull=False).values_list("user_id", flat=True)
    )
    if event.created_by_id:
        user_ids.add(event.created_by_id)
    for user in User.objects.filter(pk__in=user_ids, company=event.company_id, is_active=True):
        if user.id not in seen:
            seen.add(user.id)
            recipients.append(user)
    return recipients


def run_event_reminders(now=None):
    """Send one reminder per occurrence: 1h if within an hour, else 24h.

    Any positive time before the start qualifies, so a late or skipped beat
    does not miss an event. The unique reminder log is claimed atomically
    before sending, so concurrent workers cannot send the same reminder twice.
    If delivery raises, the claim is removed so the next run retries.
    """
    now = now or timezone.now()
    window_start = now
    window_end = now + dt.timedelta(hours=24) + dt.timedelta(seconds=1)
    sent = 0
    events = CalendarEvent.objects.filter(
        company__isnull=False, status="active", is_deleted=False,
    ).select_related("created_by").prefetch_related("attendees__user", "cancellations")
    for event in events:
        recipients = event_recipients(event)
        for occ_start, _occ_end, _date in _occurrences(event, window_start, window_end):
            delta = occ_start - now
            if delta <= dt.timedelta(0):
                continue
            kind = "1h" if delta <= dt.timedelta(hours=1) else "24h"
            log, created = CalendarEventReminderLog.objects.get_or_create(
                event=event, occurrence_start=occ_start, kind=kind,
            )
            if not created:
                continue
            try:
                deliver_event_reminder(
                    event, occ_start, kind, recipients, event.created_by,
                )
            except Exception:
                log.delete()
                raise
            sent += 1
    return {"event_reminders_sent": sent}
