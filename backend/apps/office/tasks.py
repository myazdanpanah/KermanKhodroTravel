"""کارهای زمان‌بندی‌شدهٔ اتوماسیون اداری — یادآوری کارت‌های برد وظایف."""

from __future__ import annotations

from datetime import timedelta

from celery import shared_task
from django.db.models import Q
from django.utils import timezone

from .boards import deliver_card_reminder
from .calendar import run_event_reminders
from .models import BoardCard, BoardMember, BoardTimeEntry, TaskBoard


@shared_task(name="office.remind_board_cards")
def remind_board_cards():
    """یادآوری کارهای نزدیک سررسید و عقب‌افتاده؛ هر سررسید فقط یک بار.

    کانال‌ها: اعلان داخلی، ایمیل (در صورت تنظیم SMTP) و پیام‌رسان اوربیت.
    """
    now = timezone.now()
    sent = 0

    boards = TaskBoard.objects.filter(is_active=True, reminder_enabled=True).select_related(
        "created_by"
    )
    for board in boards:
        cards = (
            BoardCard.objects.filter(board=board, is_archived=False, column__is_done=False)
            .select_related("board", "column", "assignee", "created_by")
        )

        # کارهای نزدیک سررسید
        window_end = now + timedelta(hours=max(1, board.reminder_hours_before))
        for card in cards.filter(due_at__isnull=False, due_at__gte=now, due_at__lte=window_end):
            if card.reminder_sent_for and card.due_at and (
                abs((card.reminder_sent_for - card.due_at).total_seconds()) < 60
            ):
                continue
            recipients = _recipients(card)
            if not recipients:
                continue
            when = card.due_at_jalali or timezone.localtime(card.due_at).strftime("%Y-%m-%d %H:%M")
            deliver_card_reminder(
                card,
                recipients,
                "کار نزدیک سررسید است",
                f"کارت «{card.title}» در برد «{board.name}» تا {when} سررسید دارد.",
            )
            card.reminder_sent_for = card.due_at
            card.save(update_fields=["reminder_sent_for"])
            sent += 1

        # کارهای عقب‌افتاده (حداکثر یک بار در هر ۲۴ ساعت)
        if board.remind_overdue:
            overdue = cards.filter(due_at__isnull=False, due_at__lt=now).filter(
                Q(overdue_reminded_at__isnull=True) | Q(overdue_reminded_at__lt=now - timedelta(hours=24))
            )
            for card in overdue:
                recipients = _recipients(card)
                if not recipients:
                    continue
                deliver_card_reminder(
                    card,
                    recipients,
                    "کار عقب‌افتاده است",
                    f"کارت «{card.title}» در برد «{board.name}» از سررسید گذشته است.",
                )
                card.overdue_reminded_at = now
                card.save(update_fields=["overdue_reminded_at"])
                sent += 1

    # تایمرهایی که بیش از ۱۲ ساعت باز مانده‌اند بسته می‌شوند تا زمان اشتباه ثبت نشود.
    cutoff = now - timedelta(hours=12)
    BoardTimeEntry.objects.filter(ended_at__isnull=True, started_at__lt=cutoff).update(
        ended_at=now, note="بسته‌شده به‌صورت خودکار"
    )

    return {"reminders_sent": sent}


@shared_task(name="office.remind_calendar_events")
def remind_calendar_events():
    """یادآوری ۲۴ ساعت و ۱ ساعت قبل از رویدادهای تقویم (اعلان، ایمیل، اوربیت)."""
    return run_event_reminders()


def _recipients(card):
    """مسئول کار؛ اگر ندارد، اعضای برد به‌جز سازندهٔ کارت."""
    if card.assignee_id:
        return [card.assignee]
    return [
        member.user
        for member in BoardMember.objects.filter(board=card.board)
        .select_related("user")
        .exclude(user_id=card.created_by_id)
    ]
