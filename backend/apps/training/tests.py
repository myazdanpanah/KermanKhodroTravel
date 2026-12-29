from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.tests_helpers import create_test_company, create_test_user
from apps.training.models import TrainingGuide


def _guide(scenario_id, module, roles, **payload):
    return TrainingGuide.objects.create(
        scenario_id=scenario_id,
        title=f"آموزش {scenario_id}",
        module=module,
        roles=roles,
        payload=payload,
    )


class TrainingAccessTests(TestCase):
    def setUp(self):
        self.company = create_test_company(
            "شرکت آزمایشی",
            enabled_modules=["finance", "crm", "office", "orbit", "bi_dashboard", "training"],
        )
        self.admin = create_test_user("t_admin", role="admin", company=self.company)
        self.ceo = create_test_user("t_ceo", role="ceo", company=self.company)
        self.finance = create_test_user("t_fin", role="finance", company=self.company)
        self.sales = create_test_user("t_sales", role="sales", company=self.company)
        self.shareholder = create_test_user("t_sh", role="shareholder", company=self.company)

        _guide("notifications.guide", "notifications", ["finance", "sales", "admin", "ceo", "shareholder"])
        _guide("finance.billing-dashboard", "finance", ["finance", "ceo", "admin"])
        _guide("finance.issue-invoice", "finance", ["finance", "ceo", "admin"])
        _guide("crm.dashboard-overview", "crm", ["sales", "ceo", "admin"])
        _guide("office.workbench", "office", ["finance", "sales", "admin", "ceo", "shareholder"])
        _guide("launcher.role-finance", "launcher", ["finance"])
        _guide("settings.branding", "settings", ["admin", "ceo"])
        _guide("settings.overview", "settings", ["admin", "ceo"])

        self.client = APIClient()

    def _get(self, user, url, params=None):
        self.client.force_authenticate(user=user)
        return self.client.get(url, params or {})

    def _ids(self, user):
        res = self._get(user, "/api/v1/training/guides/")
        self.assertEqual(res.status_code, 200)
        return {item["scenario_id"] for item in res.data}

    def test_admin_sees_settings_guides(self):
        ids = self._ids(self.admin)
        self.assertIn("settings.branding", ids)
        self.assertIn("finance.issue-invoice", ids)
        self.assertIn("crm.dashboard-overview", ids)

    def test_ceo_never_sees_settings_guides(self):
        # Audience lists ceo, but /erp/settings is System Administrator only.
        ids = self._ids(self.ceo)
        self.assertNotIn("settings.branding", ids)
        self.assertNotIn("settings.overview", ids)
        self.assertIn("finance.billing-dashboard", ids)
        self.assertIn("crm.dashboard-overview", ids)

    def test_finance_sees_only_finance_not_crm_or_settings(self):
        ids = self._ids(self.finance)
        self.assertIn("finance.billing-dashboard", ids)
        self.assertIn("launcher.role-finance", ids)
        self.assertIn("notifications.guide", ids)
        self.assertIn("office.workbench", ids)
        self.assertNotIn("crm.dashboard-overview", ids)
        self.assertNotIn("settings.overview", ids)
        self.assertNotIn("settings.branding", ids)

    def test_issue_invoice_guide_needs_issue_permission(self):
        self.assertNotIn("finance.issue-invoice", self._ids(self.finance))
        self.finance.can_issue = True
        self.finance.save(update_fields=["can_issue"])
        self.assertIn("finance.issue-invoice", self._ids(self.finance))

    def test_sales_sees_crm_not_finance(self):
        ids = self._ids(self.sales)
        self.assertIn("crm.dashboard-overview", ids)
        self.assertNotIn("finance.billing-dashboard", ids)
        self.assertNotIn("launcher.role-finance", ids)
        self.assertNotIn("settings.overview", ids)

    def test_shareholder_sees_office_not_finance(self):
        ids = self._ids(self.shareholder)
        self.assertIn("office.workbench", ids)
        self.assertNotIn("finance.billing-dashboard", ids)
        self.assertNotIn("launcher.role-finance", ids)
        self.assertNotIn("settings.overview", ids)

    def test_custom_role_sees_guides_of_accessible_modules(self):
        user = create_test_user("t_custom", role="marketing", company=self.company)
        user.can_view = False
        user.can_crm_view = False
        user.save(update_fields=["can_view", "can_crm_view"])
        ids = self._ids(user)
        self.assertIn("office.workbench", ids)
        self.assertIn("notifications.guide", ids)
        self.assertNotIn("finance.billing-dashboard", ids)
        self.assertNotIn("crm.dashboard-overview", ids)
        self.assertNotIn("settings.overview", ids)

    def test_custom_role_detail_respects_module_access(self):
        user = create_test_user("t_custom2", role="marketing", company=self.company)
        res = self._get(user, "/api/v1/training/guides/finance.billing-dashboard/")
        self.assertEqual(res.status_code, 200)
        res = self._get(user, "/api/v1/training/guides/settings.overview/")
        self.assertEqual(res.status_code, 403)

    def test_hidden_guide_detail_is_forbidden(self):
        res = self._get(self.sales, "/api/v1/training/guides/finance.billing-dashboard/")
        self.assertEqual(res.status_code, 403)
        res = self._get(self.finance, "/api/v1/training/guides/finance.billing-dashboard/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["scenario_id"], "finance.billing-dashboard")

    def test_detail_returns_signed_media_urls(self):
        guide = TrainingGuide.objects.get(scenario_id="office.workbench")
        guide.payload = {
            "goal": "هدف",
            "steps": [{"index": 1, "narration": "گام", "image": "office.workbench/images/a.png"}],
            "videos": {"narrated": "office.workbench/videos/narrated.mp4", "srt": "office.workbench/videos/guide.srt"},
            "pdf": "pdf/kkt-autoguide-office.pdf",
        }
        guide.save(update_fields=["payload"])
        res = self._get(self.finance, "/api/v1/training/guides/office.workbench/")
        self.assertEqual(res.status_code, 200)
        self.assertIn("/api/v1/files/?t=", res.data["steps"][0]["image_url"])
        self.assertIn("/api/v1/files/?t=", res.data["videos"]["narrated_url"])
        self.assertIn("/api/v1/files/?t=", res.data["pdf_url"])

    def test_module_off_hides_center_and_page_help(self):
        company = create_test_company("بدون آموزش", enabled_modules=["finance", "office"])
        user = create_test_user("t_fin2", role="finance", company=company)
        res = self._get(user, "/api/v1/training/guides/")
        self.assertEqual(res.status_code, 403)
        res = self._get(user, "/api/v1/training/guides/notifications.guide/")
        self.assertEqual(res.status_code, 403)
        res = self._get(user, "/api/v1/training/page-guide/", {"path": "/erp/billing"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["guides"], [])

    def test_page_guide_is_role_filtered(self):
        res = self._get(self.finance, "/api/v1/training/page-guide/", {"path": "/erp/billing"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual([g["scenario_id"] for g in res.data["guides"]], ["finance.billing-dashboard"])

        res = self._get(self.sales, "/api/v1/training/page-guide/", {"path": "/erp/billing"})
        self.assertEqual(res.data["guides"], [])

        res = self._get(self.finance, "/api/v1/training/page-guide/", {"path": "/erp/billing/invoices/12"})
        self.assertEqual(res.data["guides"], [])

    def test_page_guide_settings_tab(self):
        _guide("settings.sms", "settings", ["admin", "ceo"])
        res = self._get(
            self.admin,
            "/api/v1/training/page-guide/",
            {"path": "/erp/settings", "tab": "branding"},
        )
        self.assertEqual([g["scenario_id"] for g in res.data["guides"]], ["settings.branding"])

        res = self._get(
            self.admin,
            "/api/v1/training/page-guide/",
            {"path": "/erp/settings", "tab": "sms"},
        )
        self.assertEqual([g["scenario_id"] for g in res.data["guides"]], ["settings.sms"])

        res = self._get(
            self.ceo,
            "/api/v1/training/page-guide/",
            {"path": "/erp/settings", "tab": "sms"},
        )
        self.assertEqual(res.data["guides"], [])

    def test_page_guide_unknown_page_is_empty(self):
        res = self._get(self.admin, "/api/v1/training/page-guide/", {"path": "/erp/hr/employees"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["guides"], [])
