"""Office calendar and meetings tests."""

import datetime as dt
from unittest.mock import patch

from django.core import mail
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.accounts.tests_helpers import create_test_user

from .calendar import run_event_reminders
from .models import (
    BoardCard,
    CalendarEvent,
    CalendarEventAttendee,
    CalendarEventCancellation,
    CalendarEventReminderLog,
    MeetingDecision,
    MeetingMinutes,
    TaskBoard,
)
from .models import BoardColumn
from .tests import OfficeTestBase


class CalendarTestBase(OfficeTestBase):
    def setUp(self):
        super().setUp()
        self.client = APIClient()
        self.client.force_authenticate(self.ceo)

    def _dt(self, days=0, hours=0, minutes=0):
        return timezone.now() + dt.timedelta(days=days, hours=hours, minutes=minutes)

    def create_event(self, user=None, **overrides):
        client = self.client
        if user is not None:
            client = APIClient()
            client.force_authenticate(user)
        start = overrides.pop("starts_at", self._dt(days=1))
        end = overrides.pop("ends_at", start + dt.timedelta(hours=1))
        payload = {
            "title": "جلسه هماهنگی",
            "starts_at": start.isoformat(),
            "ends_at": end.isoformat(),
            "event_type": "meeting",
            "location": "اتاق جلسات",
            **overrides,
        }
        return client.post("/api/v1/office/calendar/events/", payload, format="json")


class CalendarEventTests(CalendarTestBase):
    def test_create_event_invites_company_user_and_external_guest(self):
        with override_settings(
            EMAIL_HOST="localhost",
            EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        ), patch("apps.office.calendar.send_orbit_message") as orbit:
            response = self.create_event(attendee_ids=[self.finance.id], guests=[
                {"name": "مهمان بیرونی", "email": "Guest@Example.com"},
            ])
        self.assertEqual(response.status_code, 201, response.data)
        data = response.data["data"]
        self.assertEqual(data["title"], "جلسه هماهنگی")
        self.assertEqual(len(data["attendees"]), 3)
        guests = [a for a in data["attendees"] if a["is_guest"]]
        self.assertEqual(len(guests), 1)
        self.assertEqual(guests[0]["name"], "مهمان بیرونی")
        self.assertEqual(guests[0]["email"], "guest@example.com")
        # Company invitee notified in-app and in Orbit.
        self.assertTrue(self.finance.notifications.filter(target_type="office_calendar_event").exists())
        orbit.assert_called_once()
        # External guest received an email invitation.
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["guest@example.com"])
        self.assertIn("جلسه هماهنگی", mail.outbox[0].body)

    def test_guest_requires_name_and_valid_email(self):
        self.assertEqual(self.create_event(guests=[{"name": "", "email": "a@b.com"}]).status_code, 400)
        self.assertEqual(self.create_event(guests=[{"name": "مهمان", "email": "bad"}]).status_code, 400)
        self.assertEqual(self.create_event(guests=[{"name": "مهمان"}]).status_code, 400)

    def test_rejects_foreign_or_unknown_attendee(self):
        response = self.create_event(attendee_ids=[self.other_user.id])
        self.assertEqual(response.status_code, 400)

    def test_validation_of_title_and_times(self):
        start = self._dt(days=1)
        self.assertEqual(self.create_event(title="").status_code, 400)
        bad_end = self.create_event(starts_at=start, ends_at=start - dt.timedelta(hours=1))
        self.assertEqual(bad_end.status_code, 400)

    def test_event_list_expands_daily_recurrence_and_skips_cancelled_occurrence(self):
        start = self._dt(days=1)
        end = start + dt.timedelta(hours=1)
        response = self.create_event(
            starts_at=start, ends_at=end, recurrence="daily",
            recurrence_until=(timezone.localtime(start).date() + dt.timedelta(days=3)),
        )
        self.assertEqual(response.status_code, 201, response.data)
        event_id = response.data["data"]["id"]
        first_date = timezone.localtime(start).date()
        cancel = self.client.post(
            f"/api/v1/office/calendar/events/{event_id}/cancel-occurrence/",
            {"occurrence_date": (first_date + dt.timedelta(days=1)).isoformat()},
            format="json",
        )
        self.assertEqual(cancel.status_code, 200)
        params = {
            "from": first_date.isoformat(),
            "to": (first_date + dt.timedelta(days=5)).isoformat(),
        }
        listed = self.client.get("/api/v1/office/calendar/events/", params)
        self.assertEqual(listed.status_code, 200)
        dates = sorted(item["occurrence_date"] for item in listed.data["data"])
        self.assertEqual(dates, [
            first_date.isoformat(),
            (first_date + dt.timedelta(days=2)).isoformat(),
            (first_date + dt.timedelta(days=3)).isoformat(),
        ])
        self.assertTrue(CalendarEventCancellation.objects.filter(event_id=event_id).exists())

    def test_monthly_recurrence_clamps_day(self):
        start = timezone.make_aware(dt.datetime(2026, 1, 31, 10, 0))
        response = self.create_event(
            starts_at=start, ends_at=start + dt.timedelta(hours=1),
            recurrence="monthly", recurrence_until=dt.date(2026, 4, 30),
        )
        self.assertEqual(response.status_code, 201, response.data)
        listed = self.client.get("/api/v1/office/calendar/events/", {
            "from": "2026-01-01", "to": "2026-05-01",
        })
        dates = sorted(item["occurrence_date"] for item in listed.data["data"])
        self.assertEqual(dates, ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"])

    def test_recurring_requires_end_date(self):
        start = self._dt(days=1)
        response = self.create_event(
            starts_at=start, ends_at=start + dt.timedelta(hours=1), recurrence="weekly",
        )
        self.assertEqual(response.status_code, 400)

    def test_conflict_is_reported_and_force_saves(self):
        start = self._dt(days=2)
        first = self.create_event(
            user=self.finance, starts_at=start, ends_at=start + dt.timedelta(hours=2),
            title="جلسه اول", attendee_ids=[],
        )
        self.assertEqual(first.status_code, 201, first.data)
        # CEO invites finance at the same time → conflict.
        conflict = self.create_event(
            user=self.ceo, starts_at=start + dt.timedelta(hours=1),
            ends_at=start + dt.timedelta(hours=3),
            title="جلسه دوم", attendee_ids=[self.finance.id],
        )
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(conflict.data["data"]["conflicts"][0]["title"], "جلسه اول")
        forced = self.create_event(
            user=self.ceo, starts_at=start + dt.timedelta(hours=1),
            ends_at=start + dt.timedelta(hours=3),
            title="جلسه دوم", attendee_ids=[self.finance.id], force=True,
        )
        self.assertEqual(forced.status_code, 201, forced.data)

    def test_visibility_and_company_isolation(self):
        created = self.create_event(attendee_ids=[self.finance.id], title="جلسه محرمانهٔ زمان")
        event_id = created.data["data"]["id"]
        # Attached finance sees it; unrelated sales gets 404.
        fin_client = APIClient()
        fin_client.force_authenticate(self.finance)
        self.assertEqual(fin_client.get(f"/api/v1/office/calendar/events/{event_id}/").status_code, 200)
        self.assertEqual(fin_client.get("/api/v1/office/calendar/events/").data["data"][0]["id"], event_id)
        sales_client = APIClient()
        sales_client.force_authenticate(self.sales)
        self.assertEqual(sales_client.get(f"/api/v1/office/calendar/events/{event_id}/").status_code, 404)
        self.assertEqual(sales_client.get("/api/v1/office/calendar/events/").data["data"], [])
        self.assertEqual(self.client.get(f"/api/v1/office/calendar/events/{created.data['data']['id']}/").status_code, 200)
        # Another company's even a privileged user cannot see it.
        other_client = APIClient()
        other_client.force_authenticate(self.other_user)
        self.assertEqual(other_client.get(f"/api/v1/office/calendar/events/{event_id}/").status_code, 404)

    def test_respond_updates_attendee_response(self):
        created = self.create_event(attendee_ids=[self.finance.id])
        event_id = created.data["data"]["id"]
        fin_client = APIClient()
        fin_client.force_authenticate(self.finance)
        response = fin_client.post(
            f"/api/v1/office/calendar/events/{event_id}/respond/",
            {"response": "accepted"}, format="json",
        )
        self.assertEqual(response.status_code, 200)
        attendee = CalendarEventAttendee.objects.get(event_id=event_id, user=self.finance)
        self.assertEqual(attendee.response, "accepted")
        self.assertIsNotNone(attendee.responded_at)
        # A non-invitee cannot respond.
        sales_client = APIClient()
        sales_client.force_authenticate(self.sales)
        self.assertEqual(sales_client.post(
            f"/api/v1/office/calendar/events/{event_id}/respond/",
            {"response": "accepted"}, format="json",
        ).status_code, 403)
        # Organizer cannot be changed by another user.
        self.assertEqual(sales_client.patch(
            f"/api/v1/office/calendar/events/{event_id}/", {"title": "x"}, format="json",
        ).status_code, 404)

    def test_update_notifies_attendees_and_adds_new_guest(self):
        created = self.create_event(attendee_ids=[self.finance.id], title="جلسه قدیمی")
        event_id = created.data["data"]["id"]
        with override_settings(
            EMAIL_HOST="localhost",
            EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        ), patch("apps.office.calendar.send_orbit_message"):
            response = self.client.patch(
                f"/api/v1/office/calendar/events/{event_id}/",
                {
                    "title": "جلسه جدید",
                    "guests": [{"name": "کارشناس بیرونی", "email": "expert@example.com"}],
                },
                format="json",
            )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["data"]["title"], "جلسه جدید")
        self.assertEqual(len(response.data["data"]["attendees"]), 3)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["expert@example.com"])

    def test_event_succeeds_and_records_failure_when_smtp_is_misconfigured(self):
        with override_settings(EMAIL_HOST="smtp.example.test"), patch(
            "apps.office.calendar.send_mail", side_effect=OSError("SMTP connection refused"),
        ) as fake_send:
            with self.assertLogs("apps.office.calendar", level="WARNING") as logs:
                created = self.create_event(
                    attendee_ids=[self.finance.id],
                    guests=[{"name": "مهمان بیرونی", "email": "guest@example.com"}],
                )
            self.assertEqual(created.status_code, 201, created.data)
            self.assertEqual(len(created.data["data"]["attendees"]), 3)
            delivery = created.data["data"]["email_delivery"]
            self.assertEqual(len(delivery), 1)
            self.assertEqual(delivery[0]["kind"], "invitation")
            self.assertEqual(delivery[0]["status"], "failed")
            self.assertEqual(delivery[0]["email"], "guest@example.com")
            self.assertIn("OSError: SMTP connection refused", delivery[0]["error"])
            self.assertTrue(any("email_failed" in msg and "invitation" in msg for msg in logs.output))

            # Cancellation also succeeds and records the failed guest email.
            event_id = created.data["data"]["id"]
            with self.assertLogs("apps.office.calendar", level="WARNING") as cancel_logs:
                cancelled = self.client.delete(f"/api/v1/office/calendar/events/{event_id}/")
        self.assertEqual(cancelled.status_code, 200)
        self.assertEqual(CalendarEvent.objects.get(pk=event_id).status, "cancelled")
        cancel_delivery = cancelled.data["data"]["email_delivery"]
        self.assertEqual(len(cancel_delivery), 1)
        self.assertEqual(cancel_delivery[0]["kind"], "cancellation")
        self.assertEqual(cancel_delivery[0]["status"], "failed")
        self.assertIn("OSError: SMTP connection refused", cancel_delivery[0]["error"])
        self.assertTrue(any("email_failed" in msg and "cancellation" in msg for msg in cancel_logs.output))
        self.assertEqual(fake_send.call_count, 2)

    def test_cancel_series_notifies_all_attendees(self):
        with patch("apps.office.calendar.send_orbit_message") as orbit:
            created = self.create_event(
                attendee_ids=[self.finance.id],
                guests=[{"name": "مهمان", "email": "guest@example.com"}],
            )
        orbit.reset_mock()
        event_id = created.data["data"]["id"]
        with override_settings(
            EMAIL_HOST="localhost",
            EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        ), patch("apps.office.calendar.send_orbit_message") as orbit2:
            response = self.client.delete(f"/api/v1/office/calendar/events/{event_id}/")
        self.assertEqual(response.status_code, 200)
        event = CalendarEvent.objects.get(pk=event_id)
        self.assertEqual(event.status, "cancelled")
        self.assertTrue(self.finance.notifications.filter(title="لغو رویداد").exists())
        orbit2.assert_called_once()
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["guest@example.com"])

    def test_meta_returns_users_boards_and_choices(self):
        board = TaskBoard.objects.create(company=self.company, name="برد جلسات")
        BoardColumn.objects.create(board=board, name="انجام", position=0)
        response = self.client.get("/api/v1/office/calendar/meta/")
        self.assertEqual(response.status_code, 200)
        data = response.data["data"]
        self.assertTrue(any(u["id"] == self.finance.id for u in data["users"]))
        self.assertTrue(any(b["id"] == board.id and len(b["columns"]) == 1 for b in data["boards"]))
        self.assertTrue(any(t["value"] == "daily" for t in data["recurrences"]))


class MeetingMinutesTests(CalendarTestBase):
    def setUp(self):
        super().setUp()
        self.board = TaskBoard.objects.create(company=self.company, name="برد پیگیری")
        self.column = BoardColumn.objects.create(board=self.board, name="در انتظار", position=0)
        self.event_id = self.create_event(
            attendee_ids=[self.finance.id], title="جلسه بررسی بودجه",
        ).data["data"]["id"]

    def test_minutes_can_be_saved_by_organizer_and_read_by_attendee(self):
        response = self.client.put(
            f"/api/v1/office/calendar/events/{self.event_id}/minutes/",
            {"agenda": "بررسی بودجه", "minutes": "مصوب شد گزارش آماده شود."},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["data"]["minutes"], "مصوب شد گزارش آماده شود.")
        fin_client = APIClient()
        fin_client.force_authenticate(self.finance)
        read = fin_client.get(f"/api/v1/office/calendar/events/{self.event_id}/minutes/")
        self.assertEqual(read.status_code, 200)
        self.assertFalse(read.data["data"]["can_edit"])
        denied = fin_client.put(
            f"/api/v1/office/calendar/events/{self.event_id}/minutes/",
            {"minutes": "تغییر غیرمجاز"}, format="json",
        )
        self.assertEqual(denied.status_code, 403)

    def test_decision_crud_and_convert_to_board_card(self):
        decision_res = self.client.post(
            f"/api/v1/office/calendar/events/{self.event_id}/decisions/",
            {
                "title": "تهیه گزارش بودجه",
                "description": "تا پایان هفته",
                "assignee_id": self.finance.id,
                "due_date": "2026-01-20",
                "due_date_jalali": "1404/10/30",
            },
            format="json",
        )
        self.assertEqual(decision_res.status_code, 201, decision_res.data)
        decision_id = decision_res.data["data"]["id"]
        update = self.client.patch(
            f"/api/v1/office/calendar/decisions/{decision_id}/",
            {"title": "تهیه گزارش نهایی بودجه"}, format="json",
        )
        self.assertEqual(update.status_code, 200)
        self.assertEqual(update.data["data"]["title"], "تهیه گزارش نهایی بودجه")

        convert = self.client.post(
            f"/api/v1/office/calendar/decisions/{decision_id}/to-task/",
            {"board_id": self.board.id, "column_id": self.column.id},
            format="json",
        )
        self.assertEqual(convert.status_code, 200, convert.data)
        card_id = convert.data["data"]["board_card"]["id"]
        card = BoardCard.objects.get(pk=card_id)
        self.assertEqual(card.title, "تهیه گزارش نهایی بودجه")
        self.assertEqual(card.assignee_id, self.finance.id)
        self.assertEqual(card.column_id, self.column.id)
        self.assertEqual(card.due_at_jalali, "1404/10/30")
        self.assertEqual(card.board_id, self.board.id)
        decision = MeetingDecision.objects.get(pk=decision_id)
        self.assertEqual(decision.board_card_id, card_id)
        # Second conversion is refused.
        again = self.client.post(
            f"/api/v1/office/calendar/decisions/{decision_id}/to-task/",
            {"board_id": self.board.id}, format="json",
        )
        self.assertEqual(again.status_code, 422)
        self.assertEqual(BoardCard.objects.filter(board=self.board).count(), 1)

    def test_minutes_only_for_meeting_events_and_attendee_scope(self):
        event = self.create_event(event_type="reminder", title="یادآور", force=True)
        event_id = event.data["data"]["id"]
        self.assertEqual(
            self.client.get(f"/api/v1/office/calendar/events/{event_id}/minutes/").status_code, 422,
        )
        sales_client = APIClient()
        sales_client.force_authenticate(self.sales)
        self.assertEqual(
            sales_client.get(f"/api/v1/office/calendar/events/{self.event_id}/minutes/").status_code,
            404,
        )


class CalendarReminderTests(CalendarTestBase):
    def test_24h_and_1h_reminders_are_sent_once_with_guest_email(self):
        now = self._dt()
        soon = now + dt.timedelta(hours=24)
        created = self.create_event(
            starts_at=soon, ends_at=soon + dt.timedelta(hours=1),
            attendee_ids=[self.finance.id],
            guests=[{"name": "مهمان", "email": "guest@example.com"}],
        )
        event_id = created.data["data"]["id"]
        CalendarEventAttendee.objects.filter(event_id=event_id, user__isnull=True).update(
            guest_email="guest@example.com",
        )
        with override_settings(
            EMAIL_HOST="localhost",
            EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        ), patch("apps.office.calendar.send_orbit_message") as orbit:
            first = run_event_reminders(now=now)
            second = run_event_reminders(now=now)
        self.assertEqual(first["event_reminders_sent"], 1)
        self.assertEqual(second["event_reminders_sent"], 0)
        self.assertTrue(self.finance.notifications.filter(title="یادآوری رویداد").exists())
        # Only the invited finance user gets an Orbit message; organizer self-call is skipped.
        orbit.assert_called_once()
        self.assertEqual(orbit.call_args.args[1].id, self.finance.id)
        recipients = [to for msg in mail.outbox for to in msg.to]
        self.assertIn("guest@example.com", recipients)
        self.assertTrue(CalendarEventReminderLog.objects.filter(event_id=event_id, kind="24h").exists())

    def test_1h_reminder_and_past_event_ignored(self):
        now = self._dt()
        starts = now + dt.timedelta(minutes=45)
        created = self.create_event(
            starts_at=starts, ends_at=starts + dt.timedelta(hours=1),
            attendee_ids=[self.finance.id],
        )
        event_id = created.data["data"]["id"]
        with patch("apps.office.calendar.send_orbit_message"):
            result = run_event_reminders(now=now)
        self.assertEqual(result["event_reminders_sent"], 1)
        self.assertTrue(CalendarEventReminderLog.objects.filter(event_id=event_id, kind="1h").exists())
        # An event that already started sends nothing.
        past_start = now - dt.timedelta(minutes=5)
        self.create_event(
            starts_at=past_start, ends_at=past_start + dt.timedelta(hours=1),
            title="شروع‌شده",
        )
        with patch("apps.office.calendar.send_orbit_message"):
            result = run_event_reminders(now=now)
        self.assertEqual(result["event_reminders_sent"], 0)

    def test_late_or_early_worker_runs_do_not_miss_or_duplicate_24h_reminder(self):
        now = self._dt()
        starts = now + dt.timedelta(hours=25)
        created = self.create_event(
            starts_at=starts, ends_at=starts + dt.timedelta(hours=1),
            attendee_ids=[self.finance.id],
        )
        event_id = created.data["data"]["id"]
        with patch("apps.office.calendar.send_orbit_message") as orbit:
            # 25 hours before: outside the window, nothing is sent.
            self.assertEqual(run_event_reminders(now=now)["event_reminders_sent"], 0)
            # Worker was down and runs 2 hours late (23h before): still sends 24h once.
            late = now + dt.timedelta(hours=2)
            self.assertEqual(run_event_reminders(now=late)["event_reminders_sent"], 1)
            # Another run an hour later must not send 24h again.
            self.assertEqual(run_event_reminders(now=late + dt.timedelta(hours=1))["event_reminders_sent"], 0)
        self.assertTrue(CalendarEventReminderLog.objects.filter(event_id=event_id, kind="24h").exists())
        self.assertFalse(CalendarEventReminderLog.objects.filter(event_id=event_id, kind="1h").exists())
        self.assertEqual(orbit.call_count, 1)

    def test_missed_24h_window_sends_only_the_1h_reminder_when_inside_an_hour(self):
        now = self._dt()
        starts = now + dt.timedelta(minutes=45)
        created = self.create_event(
            starts_at=starts, ends_at=starts + dt.timedelta(hours=1),
            attendee_ids=[self.finance.id],
        )
        event_id = created.data["data"]["id"]
        with patch("apps.office.calendar.send_orbit_message"):
            self.assertEqual(run_event_reminders(now=now)["event_reminders_sent"], 1)
            self.assertEqual(run_event_reminders(now=now + dt.timedelta(minutes=5))["event_reminders_sent"], 0)
        self.assertTrue(CalendarEventReminderLog.objects.filter(event_id=event_id, kind="1h").exists())
        self.assertFalse(CalendarEventReminderLog.objects.filter(event_id=event_id, kind="24h").exists())

    def test_concurrent_worker_does_not_send_the_same_reminder_twice(self):
        now = self._dt()
        starts = now + dt.timedelta(hours=23)
        created = self.create_event(
            starts_at=starts, ends_at=starts + dt.timedelta(hours=1),
            attendee_ids=[self.finance.id],
        )
        nested_results = []

        def deliver_and_reenter(*args, **kwargs):
            # Simulate a second worker scanning while the first is still sending.
            nested_results.append(run_event_reminders(now=now))

        with patch("apps.office.calendar.deliver_event_reminder", side_effect=deliver_and_reenter) as deliver:
            first = run_event_reminders(now=now)
        self.assertEqual(first["event_reminders_sent"], 1)
        self.assertEqual(deliver.call_count, 1)
        self.assertEqual(nested_results, [{"event_reminders_sent": 0}])
        self.assertTrue(CalendarEventReminderLog.objects.filter(
            event_id=created.data["data"]["id"], kind="24h",
        ).exists())

    def test_failed_delivery_releases_claim_for_next_run(self):
        now = self._dt()
        starts = now + dt.timedelta(hours=23)
        created = self.create_event(
            starts_at=starts, ends_at=starts + dt.timedelta(hours=1),
        )
        event_id = created.data["data"]["id"]
        with patch("apps.office.calendar.deliver_event_reminder", side_effect=RuntimeError("boom")):
            with self.assertRaises(RuntimeError):
                run_event_reminders(now=now)
        self.assertFalse(CalendarEventReminderLog.objects.filter(event_id=event_id).exists())
        with patch("apps.office.calendar.deliver_event_reminder") as deliver:
            self.assertEqual(run_event_reminders(now=now)["event_reminders_sent"], 1)
        deliver.assert_called_once()

    def test_reminders_skip_cancelled_series_and_occurrence(self):
        now = self._dt()
        soon = now + dt.timedelta(hours=24)
        created = self.create_event(starts_at=soon, ends_at=soon + dt.timedelta(hours=1))
        event_id = created.data["data"]["id"]
        CalendarEvent.objects.filter(pk=event_id).update(status="cancelled")
        with patch("apps.office.calendar.send_orbit_message"):
            self.assertEqual(run_event_reminders(now=now)["event_reminders_sent"], 0)
        self.assertFalse(CalendarEventReminderLog.objects.exists())
