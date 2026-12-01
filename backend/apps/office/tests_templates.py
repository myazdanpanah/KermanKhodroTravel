import datetime as dt
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import Company, Division, User
from apps.billing.models import CompanySettings
from apps.office.models import Correspondence, LetterTemplate, OfficeTag, Secretariat


class OfficeLetterTemplateAndPrintTests(TestCase):
    def setUp(self):
        self.company = Company.objects.create(
            name="شرکت کرمان خودرو",
            is_active=True,
            enabled_modules=["office", "billing", "bi_dashboard", "orbit", "datasets"],
        )
        self.user = User.objects.create_user(
            username="admin_office",
            company=self.company,
            role="admin",
            first_name="مدیر",
            last_name="سیستم",
        )
        self.secretariat = Secretariat.objects.create(
            company=self.company,
            name="دبیرخانه مرکزی",
            code="CENTRAL",
            number_pattern="{year}/{code}/{type}/{seq}",
        )
        self.company_settings = CompanySettings.load()
        self.company_settings.company_name = "شرکت خدمات مسافرت هوایی کرمان خودرو"
        self.company_settings.registration_number = "12345"
        self.company_settings.phone = "034-31234567"
        self.company_settings.letterhead_config = {
            "number_top_mm": 26,
            "number_left_mm": 22,
            "date_top_mm": 34,
            "date_left_mm": 22,
        }
        self.company_settings.save()

        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_letter_templates_auto_seeds_defaults(self):
        """When listing templates for the first time, default travel agency templates are seeded."""
        response = self.client.get("/api/v1/office/templates/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data.get("data", [])
        self.assertGreaterEqual(len(data), 5)
        titles = [t["title"] for t in data]
        self.assertTrue(any("معرفی‌نامه مسافر" in t for t in titles))
        self.assertTrue(any("استعلام نرخ" in t for t in titles))

    def test_create_and_delete_custom_template(self):
        """Users can create and delete custom letter templates."""
        response = self.client.post(
            "/api/v1/office/templates/",
            {
                "title": "قالب تست مسافرت سازمانی",
                "template_type": "outgoing",
                "subject_template": "درخواست رزرو اختصاصی",
                "body_template": "احتراماً تقاضای رزرو پرواز سازمانی را داریم.",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        tpl_id = response.data["data"]["id"]

        # Retrieve and verify
        res_get = self.client.get(f"/api/v1/office/templates/{tpl_id}/")
        self.assertEqual(res_get.status_code, status.HTTP_200_OK)
        self.assertEqual(res_get.data["data"]["title"], "قالب تست مسافرت سازمانی")

        # Delete
        res_del = self.client.delete(f"/api/v1/office/templates/{tpl_id}/")
        self.assertEqual(res_del.status_code, status.HTTP_200_OK)
        self.assertFalse(LetterTemplate.objects.filter(id=tpl_id).exists())

    def test_correspondence_print_data(self):
        """Print data endpoint returns full letterhead and formatted Persian digits/letter number."""
        letter = Correspondence.objects.create(
            company=self.company,
            secretariat=self.secretariat,
            correspondence_type="outgoing",
            registration_status="registered",
            registration_number="1405/CENTRAL/OUT/000041",
            letter_date=dt.date(2026, 11, 29),
            letter_date_jalali="1405/09/08",
            subject="معرفی مسافر به هتل بین‌المللی پارس",
            body="احتراماً مسافرین محترم جهت اقامت معرفی می‌گردند.",
            sender_name="امور اداری کرمان خودرو",
            sender_user=self.user,
        )

        response = self.client.get(f"/api/v1/office/correspondence/{letter.id}/print-data/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        d = response.data["data"]

        # Letter assertions
        self.assertEqual(d["letter"]["id"], letter.id)
        self.assertEqual(d["letter"]["subject"], "معرفی مسافر به هتل بین‌المللی پارس")
        self.assertEqual(d["letter"]["registration_number"], "1405/CENTRAL/OUT/000041")
        # Check Persian digits in registration number
        self.assertIn("۱۴۰۵", d["letter"]["registration_number_persian"])
        self.assertIn("۰۰۰۰۴۱", d["letter"]["registration_number_persian"])

        # Company assertions
        self.assertEqual(d["company"]["name"], "شرکت خدمات مسافرت هوایی کرمان خودرو")
        self.assertIn("number_top_mm", d["company"]["letterhead_config"])
        self.assertEqual(d["company"]["letterhead_config"]["number_top_mm"], 26)

    def test_dynamic_signatories_from_org_structure(self):
        """Signatories list is populated dynamically from users, roles, and divisions."""
        ceo = User.objects.create_user(
            username="ceo_test", company=self.company, role="ceo",
            first_name="محمدرضا", last_name="یزدان پناه",
        )
        chairman = User.objects.create_user(
            username="chair_test", company=self.company, role="chairman",
            first_name="احمد", last_name="رئیسی",
        )
        deputy = User.objects.create_user(
            username="dep_test", company=self.company, role="deputy",
            first_name="امید", last_name="دریجانی",
        )
        fin_mgr = User.objects.create_user(
            username="fin_test", company=self.company, role="finance",
            first_name="حمیدرضا", last_name="فدائی",
        )
        Division.objects.create(company=self.company, name="واحد مالی", manager=fin_mgr)
        sh = User.objects.create_user(
            username="sh_test", company=self.company, role="shareholder",
            first_name="سهام", last_name="دار",
        )

        letter = Correspondence.objects.create(
            company=self.company,
            secretariat=self.secretariat,
            correspondence_type="outgoing",
            subject="تست امضاهای پویا",
            body="متن نامه",
            sender_user=self.user,
        )
        res = self.client.get(f"/api/v1/office/correspondence/{letter.id}/print-data/")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        sigs = res.data["data"]["signatories"]
        by_key = {s["key"]: s for s in sigs}

        self.assertEqual(by_key["ceo"]["name"], "محمدرضا یزدان پناه")
        self.assertEqual(by_key["chairman"]["name"], "احمد رئیسی")
        self.assertEqual(by_key["deputy"]["name"], "امید دریجانی")
        self.assertEqual(by_key[f"user_{fin_mgr.id}"]["position"], "مدیر واحد مالی")
        self.assertNotIn(f"user_{sh.id}", by_key)
        self.assertEqual(res.data["data"]["company"]["manager_name"], ceo.get_full_name())
        self.assertIsNotNone(chairman)

    def test_delete_general_tag_separate_from_circular(self):
        """General tags can be created, listed separately, and deleted without affecting circular tags."""
        res_gen = self.client.post(
            "/api/v1/office/tags/",
            {"name": "پروژه ویژه", "category": "general", "color": "#112233"},
            format="json",
        )
        self.assertEqual(res_gen.status_code, status.HTTP_201_CREATED)
        gen_id = res_gen.data["data"]["id"]

        res_circ = self.client.post(
            "/api/v1/office/tags/",
            {"name": "بخش‌نامه پرواز", "category": "circular", "color": "#445566"},
            format="json",
        )
        self.assertEqual(res_circ.status_code, status.HTTP_201_CREATED)
        circ_id = res_circ.data["data"]["id"]

        # Deleting general tag keeps circular tag intact
        res_del = self.client.delete(f"/api/v1/office/tags/{gen_id}/")
        self.assertEqual(res_del.status_code, status.HTTP_200_OK)
        self.assertFalse(OfficeTag.objects.filter(id=gen_id).exists())
        self.assertTrue(OfficeTag.objects.filter(id=circ_id).exists())

    def test_chairman_role_matches_shareholder_access(self):
        """Chairman role gets the exact same module access and messaging restrictions as shareholder."""
        from apps.accounts.serializers import UserSerializer

        self.company.enabled_modules = ["bi_dashboard", "office", "finance", "crm", "orbit", "datasets"]
        self.company.save(update_fields=["enabled_modules"])

        shareholder = User.objects.create_user(username="sh_u", company=self.company, role="shareholder")
        chairman = User.objects.create_user(username="ch_u", company=self.company, role="chairman")

        self.assertEqual(
            UserSerializer(chairman).data["accessible_modules"],
            UserSerializer(shareholder).data["accessible_modules"],
        )
        self.assertNotIn("office", UserSerializer(chairman).data["accessible_modules"])
        self.assertIn("bi_dashboard", UserSerializer(chairman).data["accessible_modules"])

        ch_client = APIClient()
        ch_client.force_authenticate(user=chairman)
        res_search = ch_client.get("/api/v1/messaging/entities/search/?type=invoice")
        self.assertEqual(res_search.status_code, status.HTTP_200_OK)
        self.assertEqual(res_search.data, [])

    def test_reminders_are_strictly_personal_including_invoice_reminders(self):
        """Reminders list and dispatched invoice reminders are visible and delivered ONLY to the owner/issuer."""
        from django.utils import timezone
        from apps.billing.models import Invoice, Payer
        from apps.dashboards.models import Notification
        from apps.office.models import OfficeReminder
        from apps.office.services import dispatch_due_reminders

        issuer = User.objects.create_user(username="issuer_u", company=self.company, role="sales")
        finance_u = User.objects.create_user(username="fin_u", company=self.company, role="finance", can_approve=True)
        ceo_u = User.objects.create_user(username="ceo_u", company=self.company, role="ceo")

        # Personal OfficeReminder for issuer should NOT appear for CEO or Finance
        OfficeReminder.objects.create(
            company=self.company,
            title="یادآور شخصی صادرکننده",
            remind_at=timezone.now() - dt.timedelta(minutes=5),
            created_by=issuer,
            target_user=issuer,
        )

        issuer_client = APIClient()
        issuer_client.force_authenticate(user=issuer)
        ceo_client = APIClient()
        ceo_client.force_authenticate(user=ceo_u)

        self.assertEqual(len(issuer_client.get("/api/v1/office/reminders/").data["data"]), 1)
        self.assertEqual(len(ceo_client.get("/api/v1/office/reminders/").data["data"]), 0)

        # Invoice payment reminder without OfficeReminder must notify ONLY issuer
        Payer.objects.create(code="099", name="مشتری تست یادآور")
        inv = Invoice.objects.create(
            letter_number="1405/099/00001",
            payer_code="099",
            payer="مشتری تست یادآور",
            invoice_type="پرواز",
            amount=5000000,
            issue_date=dt.date(2026, 11, 29),
            requester=issuer,
            payment_reminder_at=timezone.now() - dt.timedelta(minutes=5),
            payment_reminder_sent=False,
        )
        dispatch_due_reminders()

        self.assertEqual(
            Notification.objects.filter(
                recipient=issuer, target_type="billing_invoice", target_id=str(inv.id)
            ).count(),
            1,
        )
        self.assertEqual(
            Notification.objects.filter(
                recipient=finance_u, target_type="billing_invoice", target_id=str(inv.id)
            ).count(),
            0,
        )
        self.assertEqual(
            Notification.objects.filter(
                recipient=ceo_u, target_type="billing_invoice", target_id=str(inv.id)
            ).count(),
            0,
        )

    def test_system_notification_log_only_for_system_admin(self):
        """Only System Admin (role='admin' / superuser) can view all users' notification logs."""
        from apps.dashboards.models import Notification

        staff_u = User.objects.create_user(username="staff_u", company=self.company, role="sales")
        ceo_u = User.objects.create_user(username="ceo_log", company=self.company, role="ceo")
        Notification.objects.create(recipient=staff_u, title="اعلان تستی", message="متن اعلان")

        ceo_client = APIClient()
        ceo_client.force_authenticate(user=ceo_u)
        self.assertEqual(ceo_client.get("/api/v1/dashboards/notifications/system-log/").status_code, 403)

        admin_res = self.client.get("/api/v1/dashboards/notifications/system-log/")
        self.assertEqual(admin_res.status_code, 200)
        self.assertEqual(len(admin_res.data["logs"]), 1)
        self.assertEqual(admin_res.data["logs"][0]["recipient_username"], "staff_u")

    def test_letterhead_drag_drop_design_and_temp_pdf_cleanup(self):
        """Letterhead elements save/reset cleanly, and temp PDF created for print is deleted on response close."""
        import os
        from unittest.mock import patch

        # Save custom coordinates from drag & drop editor
        res_save = self.client.put(
            "/api/v1/office/letterhead-design/",
            {
                "font_family": "'B Nazanin', Tahoma, sans-serif",
                "line_height": 2.3,
                "elements": [
                    {"id": "reg_number", "type": "reg_number", "label": "شماره", "x": 15, "y": 20, "w": 60, "h": 7, "show": True}
                ],
            },
            format="json",
        )
        self.assertEqual(res_save.status_code, 200)
        saved_els = {e["id"]: e for e in res_save.data["data"]["elements"]}
        self.assertEqual(saved_els["reg_number"]["x"], 15.0)

        letter = Correspondence.objects.create(
            company=self.company,
            secretariat=self.secretariat,
            correspondence_type="outgoing",
            subject="تست پی دی اف موقت",
            body="متن آزمایشی نامه سربرگ‌دار",
            sender_user=self.user,
        )

        created_tmp_paths = []
        import tempfile as real_tempfile
        orig_mkstemp = real_tempfile.mkstemp

        def track_mkstemp(*args, **kwargs):
            fd, p = orig_mkstemp(*args, **kwargs)
            created_tmp_paths.append(p)
            return fd, p

        with patch("apps.office.letter_pdf.html_to_pdf", return_value=b"%PDF-1.4\n%MockPDF"), \
             patch("tempfile.mkstemp", side_effect=track_mkstemp):
            res_pdf = self.client.post(
                f"/api/v1/office/correspondence/{letter.id}/pdf/",
                {"mode": "temp_print", "signatory_key": "ceo"},
                format="json",
            )
            self.assertEqual(res_pdf.status_code, 200)
            self.assertEqual(res_pdf["Content-Type"], "application/pdf")
            self.assertEqual(res_pdf["X-Temp-Pdf-Path-Cleaned"], "true")
            content = b"".join(res_pdf.streaming_content)
            self.assertTrue(content.startswith(b"%PDF-"))
            # Iterating streaming_content exhausts FileResponse and automatically closes/unlinks the temp file

        self.assertEqual(len(created_tmp_paths), 1)
        self.assertFalse(os.path.exists(created_tmp_paths[0]))
