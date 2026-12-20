"""Restricted-letter whitelist and Orbit integration tests."""

from unittest.mock import MagicMock, patch

from rest_framework.test import APIClient

from apps.accounts.models import Division, Team
from apps.accounts.tests_helpers import create_test_user

from .orbit import send_orbit_message
from .services import can_open, create_correspondence, refer_correspondence, visible_correspondence
from .tests import OfficeTestBase


class RestrictedWhitelistTests(OfficeTestBase):
    def setUp(self):
        super().setUp()
        self.client = APIClient()
        division = Division.objects.create(company=self.company, name="واحد محدود")
        self.team = Team.objects.create(division=division, name="تیم محدود")
        self.team_member = create_test_user(
            username="restricted_team_member", company=self.company, role="sales",
            division=division, team=self.team,
        )

    def _restricted(self, **extra_data):
        return self.draft(
            user=self.sales,
            confidentiality="restricted",
            extra_data=extra_data,
        )

    def test_restricted_letter_is_closed_to_managers_outside_the_whitelist(self):
        letter = self._restricted()
        manager = create_test_user(
            username="restricted_office_manager", company=self.company, role="sales",
            is_office_manager=True,
        )
        admin = create_test_user(username="restricted_admin", company=self.company, role="admin")
        self.assertFalse(can_open(self.ceo, letter))
        self.assertFalse(can_open(manager, letter))
        self.assertFalse(can_open(admin, letter))
        self.assertNotIn(letter, visible_correspondence(self.ceo))
        self.assertNotIn(letter, visible_correspondence(manager))
        self.assertNotIn(letter, visible_correspondence(admin))

    def test_restricted_whitelist_user_can_open_even_without_role(self):
        letter = self._restricted(allowed_user_ids=[self.finance.id])
        self.assertTrue(can_open(self.finance, letter))
        self.assertIn(letter, visible_correspondence(self.finance))
        self.assertFalse(can_open(self.other_user, letter))

    def test_restricted_direct_recipient_can_open_but_team_recipient_cannot(self):
        letter = self.draft(
            user=self.sales,
            confidentiality="restricted",
            recipients=[
                {"recipient_type": "user", "recipient_user_id": self.finance.id},
                {"recipient_type": "team", "recipient_team_id": self.team.id},
            ],
        )
        self.assertTrue(can_open(self.finance, letter))
        self.assertFalse(can_open(self.team_member, letter))
        self.assertNotIn(letter, visible_correspondence(self.team_member))

    def test_restricted_letter_returns_404_in_detail_api_for_manager(self):
        letter = self._restricted()
        self.client.force_authenticate(self.ceo)
        response = self.client.get(f"/api/v1/office/correspondence/{letter.id}/")
        self.assertEqual(response.status_code, 404)


class OrbitIntegrationTests(OfficeTestBase):
    def test_send_orbit_message_uses_direct_conversation_and_message_service(self):
        conversation = MagicMock(id=77)
        with patch(
            "apps.messaging.services.conversation_service.get_or_create_direct_conversation",
            return_value=(conversation, True),
        ) as get_conv, patch(
            "apps.messaging.services.message_service.send_message",
        ) as send:
            sent = send_orbit_message(self.ceo, self.finance, "سلام از Office")
        self.assertTrue(sent)
        get_conv.assert_called_once()
        send.assert_called_once()
        self.assertEqual(send.call_args.args[2], 77)
        self.assertEqual(send.call_args.args[3], "سلام از Office")

    def test_send_orbit_message_skips_self_and_empty_text(self):
        with patch("apps.messaging.services.message_service.send_message") as send:
            self.assertFalse(send_orbit_message(self.ceo, self.ceo, "متن"))
            self.assertFalse(send_orbit_message(self.ceo, self.finance, "   "))
        send.assert_not_called()

    def test_referral_sends_an_orbit_direct_message(self):
        letter = self.draft()
        with patch(
            "apps.messaging.services.conversation_service.get_or_create_direct_conversation",
            return_value=(MagicMock(id=5), True),
        ), patch("apps.messaging.services.message_service.send_message") as send:
            refer_correspondence(letter, self.ceo, {
                "target_type": "user", "user_id": self.finance.id,
                "route_type": "action", "instruction": "بررسی کنید",
            })
        send.assert_called_once()
        text = send.call_args.args[3]
        self.assertIn("نامه آزمایشی", text)
        self.assertIn("بررسی کنید", text)
