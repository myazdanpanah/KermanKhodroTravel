"""End-to-end checks for Office signature privacy and route grants."""

import io
import shutil
import tempfile

from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.tests_helpers import create_test_company, create_test_user

from .models import Correspondence, CorrespondenceRoute
from .services import signature_access_user_ids


def make_png(color):
    image = Image.new("RGB", (6, 6), color)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


class SignatureAccessRuleTests(TestCase):
    def setUp(self):
        self.media_root = tempfile.mkdtemp(prefix="kkt-signature-access-")
        self.media_override = override_settings(MEDIA_ROOT=self.media_root)
        self.media_override.enable()

        self.company = create_test_company()
        self.company.enable_module("office")
        self.writer = create_test_user(
            username="sig_writer", company=self.company, role="sales",
            first_name="نویسنده", last_name="نامه",
        )
        self.signer = create_test_user(
            username="sig_signer", company=self.company, role="ceo",
            first_name="امضاکننده", last_name="اصلی",
        )
        self.other = create_test_user(
            username="sig_other", company=self.company, role="sales",
            first_name="کاربر", last_name="دیگر",
        )
        self.admin = create_test_user(
            username="sig_admin", company=self.company, role="admin",
            first_name="مدیر", last_name="سیستم",
        )
        for user, color in (
            (self.writer, (10, 80, 140)),
            (self.signer, (150, 30, 40)),
            (self.other, (20, 120, 60)),
            (self.admin, (90, 60, 140)),
        ):
            user.signature.save(
                f"{user.username}.png", ContentFile(make_png(color)), save=True,
            )

        self.letter = self.create_letter("نامه اصلی امضا")
        self.other_letter = self.create_letter("نامه دوم امضا")
        self.route = CorrespondenceRoute.objects.create(
            correspondence=self.letter,
            from_user=self.writer,
            to_user=self.signer,
            route_type="signature",
            instruction="لطفاً امضا کنید",
            route_status="pending",
        )
        self.client = APIClient()

    def tearDown(self):
        self.media_override.disable()
        shutil.rmtree(self.media_root, ignore_errors=True)

    def create_letter(self, subject):
        return Correspondence.objects.create(
            company=self.company,
            correspondence_type="outgoing",
            subject=subject,
            body="متن نامه آزمایشی",
            sender_type="internal",
            sender_user=self.writer,
            owner=self.writer,
            created_by=self.writer,
            updated_by=self.writer,
        )

    def as_user(self, user):
        self.client.force_authenticate(user=user)
        return self.client

    def signature_ids(self, user, letter=None):
        params = {"letter_id": letter.id} if letter is not None else {}
        response = self.as_user(user).get("/api/v1/office/signatures/", params)
        self.assertEqual(response.status_code, 200, response.data)
        return {row["user_id"] for row in response.data["data"]}

    def signer_uri(self):
        return self.as_user(self.signer).get("/api/v1/office/signatures/").data["data"][0][
            "signature_data_uri"
        ]

    def test_every_user_only_sees_their_own_signature_by_default(self):
        for user in (self.writer, self.signer, self.other, self.admin):
            self.assertEqual(self.signature_ids(user), {user.id})
            self.assertEqual(self.signature_ids(user, self.letter), {user.id})
            self.assertEqual(self.signature_ids(user, self.other_letter), {user.id})

    def test_pending_signature_route_does_not_grant_access(self):
        self.assertEqual(self.signature_ids(self.writer, self.letter), {self.writer.id})

        response = self.as_user(self.writer).get(
            f"/api/v1/office/correspondence/{self.letter.id}/print-data/"
        )
        self.assertEqual(response.status_code, 200)
        signer_row = next(
            row for row in response.data["data"]["signatories"]
            if row["user_id"] == self.signer.id
        )
        self.assertEqual(signer_row["signature_data_uri"], "")

    def test_only_the_route_assignee_can_accept_a_signature_route(self):
        for actor in (self.writer, self.admin):
            response = self.as_user(actor).post(
                f"/api/v1/office/correspondence/{self.letter.id}/routes/{self.route.id}/respond/",
                {"action": "accept"},
                format="json",
            )
            self.assertEqual(response.status_code, 403, response.data)
        self.route.refresh_from_db()
        self.assertEqual(self.route.route_status, "pending")
        self.assertEqual(self.signature_ids(self.writer, self.letter), {self.writer.id})

    def test_accepting_signature_route_grants_writer_for_that_letter_only(self):
        response = self.as_user(self.signer).post(
            f"/api/v1/office/correspondence/{self.letter.id}/routes/{self.route.id}/respond/",
            {"action": "accept"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)

        self.assertEqual(
            self.signature_ids(self.writer, self.letter),
            {self.writer.id, self.signer.id},
        )
        self.assertEqual(self.signature_ids(self.writer), {self.writer.id})
        self.assertEqual(self.signature_ids(self.writer, self.other_letter), {self.writer.id})
        self.assertEqual(self.signature_ids(self.signer, self.letter), {self.signer.id})
        self.assertEqual(
            self.signature_ids(self.other, self.letter), {self.other.id}
        )
        self.assertEqual(
            self.signature_ids(self.admin, self.letter), {self.admin.id}
        )

        # Completing the route keeps the grant for the same letter.
        response = self.as_user(self.signer).post(
            f"/api/v1/office/correspondence/{self.letter.id}/routes/{self.route.id}/respond/",
            {"action": "complete"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(
            self.signature_ids(self.writer, self.letter),
            {self.writer.id, self.signer.id},
        )

    def test_print_data_and_rendered_letter_only_include_granted_signature(self):
        signer_uri = self.signer_uri()
        self.assertTrue(signer_uri.startswith("data:image/png;base64,"))
        signer_png_b64 = signer_uri.split(",", 1)[1]

        from .letter_pdf import build_letter_html

        before_html = build_letter_html(
            self.letter,
            allowed_signature_user_ids=signature_access_user_ids(self.writer, self.letter),
        )
        self.assertNotIn(signer_png_b64, before_html)

        response = self.as_user(self.writer).get(
            f"/api/v1/office/correspondence/{self.letter.id}/print-data/"
        )
        self.assertEqual(response.status_code, 200)
        signer_row = next(
            row for row in response.data["data"]["signatories"]
            if row["user_id"] == self.signer.id
        )
        self.assertEqual(signer_row["signature_data_uri"], "")

        self.as_user(self.signer).post(
            f"/api/v1/office/correspondence/{self.letter.id}/routes/{self.route.id}/respond/",
            {"action": "accept"},
            format="json",
        )

        after_html = build_letter_html(
            self.letter,
            allowed_signature_user_ids=signature_access_user_ids(self.writer, self.letter),
        )
        self.assertIn(signer_png_b64, after_html)

        response = self.as_user(self.writer).get(
            f"/api/v1/office/correspondence/{self.letter.id}/print-data/"
        )
        self.assertEqual(response.status_code, 200)
        signer_row = next(
            row for row in response.data["data"]["signatories"]
            if row["user_id"] == self.signer.id
        )
        self.assertTrue(signer_row["signature_data_uri"].startswith("data:image/png;base64,"))

        # Another letter still hides the signer's signature.
        response = self.as_user(self.writer).get(
            f"/api/v1/office/correspondence/{self.other_letter.id}/print-data/"
        )
        self.assertEqual(response.status_code, 200)
        other_signer_row = next(
            row for row in response.data["data"]["signatories"]
            if row["user_id"] == self.signer.id
        )
        self.assertEqual(other_signer_row["signature_data_uri"], "")
