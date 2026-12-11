"""Smoke tests for the task-board API: flow, time tracking, access rules."""

import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.tests_helpers import create_test_company, create_test_user


class BoardSmokeTests(TestCase):
    def setUp(self):
        self.company = create_test_company()
        self.company.enable_module("office")
        self.ceo = create_test_user(username="b_ceo", company=self.company, role="ceo")
        self.staff = create_test_user(username="b_staff", company=self.company, role="sales")
        self.client = APIClient()
        self.client.force_authenticate(user=self.ceo)

    def test_full_flow(self):
        res = self.client.post(
            "/api/v1/office/boards/",
            {"name": "برد اداری", "visibility": "company"},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)
        board = res.json()["data"]
        self.assertEqual(len(board["columns"]), 3)

        res = self.client.post(
            f"/api/v1/office/boards/{board['id']}/cards/",
            {
                "title": "کار یک",
                "column_id": board["columns"][0]["id"],
                "assignee_id": self.staff.id,
                "priority": "high",
                "due_at": "2026-12-12T17:00:00",
                "due_at_jalali": "1405/09/21",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)
        card = res.json()["data"]

        res = self.client.post(
            f"/api/v1/office/cards/{card['id']}/move/",
            {"column_id": board["columns"][2]["id"], "position": 0},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertTrue(res.json()["data"]["is_done"])

        res = self.client.post(
            f"/api/v1/office/cards/{card['id']}/time/", {"minutes": 45}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.json()["data"]["time_spent_minutes"], 45)

        res = self.client.post(f"/api/v1/office/cards/{card['id']}/time/start/", {}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        res = self.client.post(f"/api/v1/office/cards/{card['id']}/time/stop/", {}, format="json")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertGreaterEqual(res.json()["data"]["time_spent_minutes"], 46)

        res = self.client.post(
            f"/api/v1/office/cards/{card['id']}/comments/", {"body": "پیگیری شد"}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.content)

        res = self.client.get("/api/v1/office/boards/report/")
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.json()["data"]["total_minutes"] >= 46, True)

        res = self.client.get("/api/v1/office/boards/my-tasks/")
        self.assertEqual(res.status_code, 200, res.content)

        # Columns can be created, renamed and reordered.
        res = self.client.post(
            f"/api/v1/office/boards/{board['id']}/columns/", {"name": "بررسی"}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.content)
        columns = res.json()["data"]["columns"]
        self.assertEqual(columns[-1]["name"], "بررسی")
        new_column = columns[-1]

        res = self.client.patch(
            f"/api/v1/office/boards/{board['id']}/columns/{new_column['id']}/",
            {"name": "در حال بررسی"},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)

        order = [new_column["id"]] + [c["id"] for c in columns[:-1]]
        res = self.client.post(
            f"/api/v1/office/boards/{board['id']}/columns/reorder/",
            {"order": order},
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.content)
        columns = res.json()["data"]["columns"]
        self.assertEqual(columns[0]["name"], "در حال بررسی")
        self.assertEqual([c["position"] for c in columns], list(range(len(columns))))

        # A cover image can be uploaded and removed again.
        png = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06"
            b"\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00"
            b"\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        with override_settings(MEDIA_ROOT=tempfile.mkdtemp(prefix="kkt-board-cover-")):
            res = self.client.patch(
                f"/api/v1/office/boards/{board['id']}/",
                {"cover_image": SimpleUploadedFile("cover.png", png, content_type="image/png")},
                format="multipart",
            )
            self.assertEqual(res.status_code, 200, res.content)
            self.assertTrue(res.json()["data"]["cover_image"])
            res = self.client.patch(
                f"/api/v1/office/boards/{board['id']}/", {"clear_cover": True}, format="json"
            )
            self.assertEqual(res.status_code, 200, res.content)
            self.assertEqual(res.json()["data"]["cover_image"], "")

            # A non-image file is refused with a Persian message.
            res = self.client.patch(
                f"/api/v1/office/boards/{board['id']}/",
                {"cover_image": SimpleUploadedFile("notes.txt", b"hello", content_type="text/plain")},
                format="multipart",
            )
            self.assertEqual(res.status_code, 400, res.content)
            self.assertIn("فرمت تصویر", res.json()["message"])

        # Regular staff sees the company board, cannot create one.
        self.client.force_authenticate(user=self.staff)
        res = self.client.get("/api/v1/office/boards/")
        self.assertEqual(len(res.json()["data"]), 1)
        res = self.client.get("/api/v1/office/boards/my-tasks/")
        self.assertEqual(len(res.json()["data"]), 1)
        res = self.client.post("/api/v1/office/boards/", {"name": "x"}, format="json")
        self.assertEqual(res.status_code, 403)

        # Assignment notification is in the feed.
        from apps.dashboards.models import Notification

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.staff, target_type="office_board_card"
            ).exists()
        )
