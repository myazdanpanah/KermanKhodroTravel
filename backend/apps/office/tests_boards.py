"""Smoke tests for the task-board API: flow, time tracking, access rules."""

from django.test import TestCase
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
