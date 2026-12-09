import datetime as dt
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.accounts.models import Company, Division, Team, User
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
        ch_mods = UserSerializer(chairman).data["accessible_modules"]
        self.assertIn("office", ch_mods)
        self.assertIn("bi_dashboard", ch_mods)
        self.assertNotIn("finance", ch_mods)
        self.assertNotIn("crm", ch_mods)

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

    def test_hierarchical_recipients_and_board_correspondence_access(self):
        """Meta orders recipients by org hierarchy with separate shareholders section and enforces senior-only targeting for board/shareholders."""
        chairman = User.objects.create_user(
            username="chair_h", company=self.company, role="chairman", first_name="رئیس", last_name="هیات"
        )
        ceo = User.objects.create_user(
            username="ceo_h", company=self.company, role="ceo", first_name="محمدرضا", last_name="مدیرعامل"
        )
        deputy = User.objects.create_user(
            username="dep_h", company=self.company, role="deputy", first_name="امید", last_name="قائم"
        )
        div_mgr = User.objects.create_user(
            username="div_h", company=self.company, role="finance", can_approve=True, first_name="حمید", last_name="واحد"
        )
        div = Division.objects.create(company=self.company, name="واحد مالی", manager=div_mgr)
        team_lead = User.objects.create_user(
            username="team_h", company=self.company, role="sales", first_name="تیم", last_name="لید"
        )
        Team.objects.create(division=div, name="تیم فروش", manager=team_lead)
        staff = User.objects.create_user(
            username="staff_h", company=self.company, role="sales", first_name="الناز", last_name="کارشناس"
        )
        shareholder = User.objects.create_user(
            username="sh_h", company=self.company, role="shareholder", first_name="سهام", last_name="دار"
        )

        # 1. CEO sees all 7 hierarchy groups in exact order with shareholders separate
        ceo_client = APIClient()
        ceo_client.force_authenticate(user=ceo)
        ceo_meta = ceo_client.get("/api/v1/office/meta/").data["data"]
        group_keys = [g["key"] for g in ceo_meta["user_groups"]]
        self.assertEqual(
            group_keys,
            ["chairman", "ceo", "deputy", "division_managers", "team_managers", "staff", "shareholders"],
        )

        # CEO can send an important letter to shareholder for information
        res_to_sh = ceo_client.post(
            "/api/v1/office/correspondence/",
            {
                "subject": "گزارش مهم هیئت مدیره",
                "correspondence_type": "internal",
                "recipients": [{"recipient_type": "user", "recipient_user_id": shareholder.id, "delivery_type": "information"}],
            },
            format="json",
        )
        self.assertEqual(res_to_sh.status_code, 201)

        # 2. Shareholder and Chairman only see senior managers in meta, no teams/divisions, no junior staff
        for board_user in (shareholder, chairman):
            bc = APIClient()
            bc.force_authenticate(user=board_user)
            bmeta = bc.get("/api/v1/office/meta/").data["data"]
            self.assertEqual(bmeta["teams"], [])
            self.assertEqual(bmeta["divisions"], [])
            visible_ids = {u["id"] for u in bmeta["users"]}
            self.assertIn(ceo.id, visible_ids)
            self.assertIn(deputy.id, visible_ids)
            self.assertIn(div_mgr.id, visible_ids)
            self.assertNotIn(team_lead.id, visible_ids)
            self.assertNotIn(staff.id, visible_ids)

            # Forbidden to target junior staff
            bad_letter = bc.post(
                "/api/v1/office/correspondence/",
                {
                    "subject": "تست دسترسی غیرمجاز",
                    "correspondence_type": "internal",
                    "recipients": [{"recipient_type": "user", "recipient_user_id": staff.id, "delivery_type": "primary"}],
                },
                format="json",
            )
            self.assertEqual(bad_letter.status_code, 403)

            # Allowed to target CEO
            good_letter = bc.post(
                "/api/v1/office/correspondence/",
                {
                    "subject": "نامه به مدیرعامل",
                    "correspondence_type": "internal",
                    "recipients": [{"recipient_type": "user", "recipient_user_id": ceo.id, "delivery_type": "primary"}],
                },
                format="json",
            )
            self.assertEqual(good_letter.status_code, 201)

            # Forbidden from contracts & business links
            self.assertEqual(bc.get("/api/v1/office/contracts/").status_code, 403)

        # 3. Junior staff cannot see shareholders/chairman or address them
        staff_client = APIClient()
        staff_client.force_authenticate(user=staff)
        smeta = staff_client.get("/api/v1/office/meta/").data["data"]
        s_ids = {u["id"] for u in smeta["users"]}
        self.assertNotIn(shareholder.id, s_ids)
        self.assertNotIn(chairman.id, s_ids)
        bad_staff_letter = staff_client.post(
            "/api/v1/office/correspondence/",
            {
                "subject": "ارسال غیرمجاز به سهامدار",
                "correspondence_type": "internal",
                "recipients": [{"recipient_type": "user", "recipient_user_id": shareholder.id, "delivery_type": "primary"}],
            },
            format="json",
        )
        self.assertEqual(bad_staff_letter.status_code, 403)

    def test_hotel_reservation_multi_passenger_checkboxes_and_print_html(self):
        """Structured hotel reservation supports multiple passengers, service checkboxes, stamp & PDF HTML."""
        from apps.office.letter_pdf import build_letter_html

        # Legacy default template gets upgraded automatically when templates are listed
        LetterTemplate.objects.create(
            company=self.company,
            title="معرفی‌نامه مسافر به هتل و تأییدیه اقامت",
            template_type="outgoing",
            subject_template="قدیمی",
            body_template="شماره واچر / رفرنس رزرواسیون: {{شماره_واچر}}",
            is_default=True,
        )
        tpl_res = self.client.get("/api/v1/office/templates/")
        self.assertEqual(tpl_res.status_code, status.HTTP_200_OK)
        hotel_tpl = next(t for t in tpl_res.data["data"] if "معرفی‌نامه مسافر به هتل" in t["title"])
        self.assertEqual(hotel_tpl["subject_template"], "درخواست رزرو اتاق")
        self.assertNotIn("شماره واچر", hotel_tpl["body_template"])

        # Create letter with multiple passengers and checkboxes in extra_data
        reservation_payload = {
            "hotel_name": "هتل پارسیان آزادی",
            "check_in_gregorian": "2026-12-10",
            "check_in_jalali": "1405/09/19",
            "check_out_gregorian": "2026-12-12",
            "check_out_jalali": "1405/09/21",
            "nights": 2,
            "rooms": {"single": 1, "double": 1, "suite": 0},
            "passengers": [
                {"honorific": "آقای", "name": "حمیدرضا خوش‌کب‌زاده", "national_id": "0012345678"},
                {"honorific": "خانم", "name": "سارا کریمی", "national_id": "2990123456"},
            ],
            "services": {
                "accommodation": True,
                "breakfast": True,
                "lunch": False,
                "dinner": True,
                "vip": False,
            },
            "remarks": "اتاق آرام و رو به حیاط لطفا",
            "contact_phone": "021-88540000",
        }
        create_res = self.client.post(
            "/api/v1/office/correspondence/",
            {
                "subject": "درخواست رزرو اتاق",
                "body": "متن رزرو",
                "correspondence_type": "outgoing",
                "extra_data": {"hotel_reservation": reservation_payload},
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, 201)
        letter_id = create_res.data["data"]["id"]

        # Update draft adds third passenger
        reservation_payload["passengers"].append(
            {"honorific": "آقای", "name": "مسعود تکاور", "national_id": "3130987654"}
        )
        patch_res = self.client.patch(
            f"/api/v1/office/correspondence/{letter_id}/",
            {"extra_data": {"hotel_reservation": reservation_payload}},
            format="json",
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(len(patch_res.data["data"]["extra_data"]["hotel_reservation"]["passengers"]), 3)

        # Print data exposes extra_data and reservation stamp URI
        print_res = self.client.get(f"/api/v1/office/correspondence/{letter_id}/print-data/")
        self.assertEqual(print_res.status_code, 200)
        pdata = print_res.data["data"]
        self.assertTrue(pdata["company"]["reservation_stamp_data_uri"].startswith("data:image/png;base64,"))
        self.assertEqual(len(pdata["letter"]["extra_data"]["hotel_reservation"]["passengers"]), 3)

        # HTML renderer includes all passengers, IDs, services checkboxes, corporate invoice & stamp
        letter = Correspondence.objects.get(pk=letter_id)
        html_out = build_letter_html(letter)
        self.assertIn("درخواست رزرو اتاق", html_out)
        self.assertIn("مدیریت محترم رزرواسیون هتل پارسیان آزادی", html_out)
        self.assertIn("حمیدرضا خوش‌کب‌زاده", html_out)
        self.assertIn("0012345678", html_out)
        self.assertIn("سارا کریمی", html_out)
        self.assertIn("مسعود تکاور", html_out)
        self.assertIn("✓", html_out)
        self.assertIn("خدمات درخواستی به عهده شرکت: اقامت و صبحانه و شام", html_out)
        self.assertIn("10102299450", html_out)
        self.assertIn("187914", html_out)
        self.assertIn("411155933751", html_out)
        self.assertIn("با تشکر- مسئول رزرواسیون", html_out)
        self.assertIn("data:image/png;base64,", html_out)

    def test_finance_manager_signature_and_title_only_on_invoices_and_debt_letters(self):
        """
        Finance manager's Office signature is used on issued invoices and debt declaration letters
        with position 'مدیر مالی و اداری', while regular office letters keep normal titles.
        """
        from django.core.files.uploadedfile import SimpleUploadedFile
        from apps.billing.models import ApprovalRequest, Payer
        from apps.billing.services.generation import build_context, build_invoice_context
        from apps.office.letter_pdf import resolve_org_signatories

        fin_mgr = User.objects.create_user(
            username="fin_mgr_sig",
            company=self.company,
            role="finance",
            can_approve=True,
            first_name="حمیدرضا",
            last_name="فدائی",
        )
        # Upload a tiny valid 1x1 PNG signature through the Office endpoint
        tiny_png = (
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
            b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q"
            b"\x00\x00\x00\x00IEND\xaeB`\x82"
        )
        upload_res = self.client.post(
            f"/api/v1/office/users/{fin_mgr.id}/signature/",
            {"file": SimpleUploadedFile("fin_sig.png", tiny_png, content_type="image/png")},
            format="multipart",
        )
        self.assertEqual(upload_res.status_code, 200)
        self.assertTrue(upload_res.data["data"]["signature_data_uri"].startswith("data:image/png;base64,"))

        # 1. Ordinary office letter keeps normal title ('مدیر بخش مالی'), NOT 'مدیر مالی و اداری'
        normal_letter = Correspondence.objects.create(
            company=self.company,
            secretariat=self.secretariat,
            correspondence_type="internal",
            subject="نامه عادی داخلی",
            body="متن عادی",
        )
        _, normal_sigs = resolve_org_signatories(normal_letter, self.company_settings)
        fin_sig_normal = next(s for s in normal_sigs if s["user_id"] == fin_mgr.id)
        self.assertNotEqual(fin_sig_normal["position"], "مدیر مالی و اداری")
        self.assertTrue(fin_sig_normal["signature_data_uri"].startswith("data:image/png;base64,"))

        # 2. Office Debt Declaration Letter gets Finance Manager + 'مدیر مالی و اداری'
        debt_letter = Correspondence.objects.create(
            company=self.company,
            secretariat=self.secretariat,
            correspondence_type="outgoing",
            subject="ارسال صورت‌حساب و درخواست واریز بدهی",
            body="صورت‌حساب جهت واریز بدهی ارسال می‌گردد.",
        )
        print_res = self.client.get(f"/api/v1/office/correspondence/{debt_letter.id}/print-data/")
        self.assertEqual(print_res.status_code, 200)
        self.assertTrue(print_res.data["data"]["letter"]["is_debt_letter"])
        fin_sig_debt = next(s for s in print_res.data["data"]["signatories"] if s["user_id"] == fin_mgr.id)
        self.assertEqual(fin_sig_debt["position"], "مدیر مالی و اداری")

        # 3. Issued Invoice PDF context & Billing Debt Letter use Finance Manager signature & 'مدیر مالی و اداری'
        Payer.objects.create(code="P100", name="شرکت آزمایشی")
        req = ApprovalRequest.objects.create(
            requester=self.user,
            payer_code="P100",
            payer_name="شرکت آزمایشی",
            letter_number="1405/001/00001",
            letter_date="1405/09/10",
            start_day=1,
            end_day=30,
            month="آذر",
            year=1405,
            period_range="آذر ۱۴۰۵",
            service_type="پرواز",
            flight_data=[{"بدهکار": 5000000, "بستانکار": 0}],
        )
        inv_ctx = build_invoice_context(req, "flight", [{"ردیف": 1, "بدهکار": 5000000, "بستانکار": 0}], req.letter_number)
        self.assertEqual(inv_ctx["seller"]["manager_name"], "حمیدرضا فدائی")
        self.assertEqual(inv_ctx["seller"]["manager_position"], "مدیر مالی و اداری")
        self.assertTrue(inv_ctx["seller"]["signature"].startswith("data:image/png;base64,"))

        debt_ctx = build_context(req, [{"بدهکار": 5000000, "بستانکار": 0}], ["بدهکار"])
        self.assertEqual(debt_ctx["variant"], "debt")
        self.assertEqual(debt_ctx["manager_name"], "حمیدرضا فدائی")
        self.assertEqual(debt_ctx["manager_position"], "مدیر مالی و اداری")
        self.assertTrue(debt_ctx["signature_data_uri"].startswith("data:image/png;base64,"))

    def test_counterparty_logging_customer_meta_and_draft_15m_alert(self):
        """
        Counterparty organizations are exposed in meta alongside customers, logged in actions,
        and filterable; drafts unregistered after 15 minutes fire an alert notification.
        """
        from datetime import timedelta
        from django.utils import timezone
        from apps.billing.models import Payer
        from apps.dashboards.models import Notification
        from apps.office.services import dispatch_due_reminders

        Payer.objects.create(code="C901", name="هواپیمایی ماهان", is_active=True)

        create_res = self.client.post(
            "/api/v1/office/correspondence/",
            {
                "subject": "نامه پیگیری پرواز",
                "body": "متن مکاتبه با ایرلاین",
                "correspondence_type": "outgoing",
                "sender_organization": "هواپیمایی ماهان",
                "extra_data": {"counterparty_customer_code": "C901"},
            },
            format="json",
        )
        self.assertEqual(create_res.status_code, 201)
        letter_id = create_res.data["data"]["id"]

        # Meta includes customers and logged counterparty organizations
        meta_res = self.client.get("/api/v1/office/meta/")
        self.assertEqual(meta_res.status_code, 200)
        self.assertIn("هواپیمایی ماهان", meta_res.data["data"]["counterparty_organizations"])
        self.assertTrue(any(c["name"] == "هواپیمایی ماهان" for c in meta_res.data["data"]["customers"]))

        # Filter by organization returns the letter
        filtered = self.client.get("/api/v1/office/correspondence/", {"organization": "ماهان"})
        self.assertEqual(filtered.status_code, 200)
        self.assertTrue(any(item["id"] == letter_id for item in filtered.data["data"]))

        # Timeline action logged the counterparty organization
        timeline = self.client.get(f"/api/v1/office/correspondence/{letter_id}/timeline/")
        self.assertEqual(timeline.status_code, 200)
        self.assertTrue(any("هواپیمایی ماهان" in (ev.get("note") or "") for ev in timeline.data["data"]))

        # 15-minute draft alert fires when draft age >= 15 minutes
        Correspondence.objects.filter(pk=letter_id).update(
            created_at=timezone.now() - timedelta(minutes=16)
        )
        dispatch_due_reminders()
        alerts = Notification.objects.filter(
            recipient=self.user,
            target_type="office_correspondence",
            target_id=str(letter_id),
            title__contains="هشدار تعیین تکلیف پیش‌نویس",
        )
        self.assertEqual(alerts.count(), 1)
        # Running again does not duplicate the alert
        dispatch_due_reminders()
        self.assertEqual(alerts.count(), 1)

    def test_sales_only_hotel_capability_template_edit_and_separate_stamp_box(self):
        """
        Hotel form capability is restricted to Sales users; templates are editable in Secretariat;
        signatory text is customizable/shortenable and stamp/signature lives in its own element.
        """
        from apps.office.letter_pdf import build_letter_html, default_letter_elements

        # 1. Sales-only capability
        admin_meta = self.client.get("/api/v1/office/meta/").data["data"]
        self.assertFalse(admin_meta["capabilities"]["can_use_hotel_reservation_form"])

        sales_user = User.objects.create_user(
            username="sales_hotel_user", company=self.company, role="sales",
            first_name="کارشناس", last_name="فروش",
        )
        fin_user = User.objects.create_user(
            username="fin_non_sales", company=self.company, role="finance",
        )
        sc = APIClient()
        sc.force_authenticate(user=sales_user)
        self.assertTrue(sc.get("/api/v1/office/meta/").data["data"]["capabilities"]["can_use_hotel_reservation_form"])

        fc = APIClient()
        fc.force_authenticate(user=fin_user)
        self.assertFalse(fc.get("/api/v1/office/meta/").data["data"]["capabilities"]["can_use_hotel_reservation_form"])

        # 2. Ready templates can be edited via Secretariat template detail API
        tpls = self.client.get("/api/v1/office/templates/").data["data"]
        tpl_id = tpls[0]["id"]
        put_res = self.client.put(
            f"/api/v1/office/templates/{tpl_id}/",
            {"subject_template": "موضوع ویرایش‌شده دبیرخانه"},
            format="json",
        )
        self.assertEqual(put_res.status_code, 200)
        self.assertEqual(put_res.data["data"]["subject_template"], "موضوع ویرایش‌شده دبیرخانه")

        # 3. Separate stamp_signature box & editable/shortenable signatory text
        els = default_letter_elements({})
        types = [el["type"] for el in els]
        self.assertIn("signatory", types)
        self.assertIn("stamp_signature", types)

        letter = Correspondence.objects.create(
            company=self.company,
            secretariat=self.secretariat,
            correspondence_type="outgoing",
            subject="نامه تست امضا",
            body="متن نامه تست",
        )
        # Shorten signatory text to name + position only
        custom_els = [
            ({**el, "text": "{signatory_name}\n{signatory_position}"} if el["type"] == "signatory" else el)
            for el in els
        ]
        html_short = build_letter_html(letter, overrides={
            "elements": custom_els,
            "signatory_name": "محمدرضا یزدان‌پناه",
            "signatory_position": "مدیرعامل",
        })
        self.assertNotIn("با احترام و آرزوی توفیق", html_short)
        self.assertIn("محمدرضا یزدان‌پناه", html_short)
        self.assertIn("مدیرعامل", html_short)
