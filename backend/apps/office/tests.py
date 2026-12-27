"""Nexivo Office tests — numbering, access control, workbench, business links."""

import datetime

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.tests_helpers import create_test_company, create_test_user
from apps.finance.models import Customer, FiscalYear, Invoice, Receipt

from .business import links_for, resolve
from .models import Correspondence, CorrespondenceRecipient, Secretariat
from .services import (
    OfficeError,
    archive_correspondence,
    can_open,
    create_correspondence,
    refer_correspondence,
    register_correspondence,
    reply_to_correspondence,
    visible_correspondence,
)


class OfficeTestBase(TestCase):
    def setUp(self):
        self.company = create_test_company()
        self.company.enable_module("office")
        self.ceo = create_test_user(username="office_ceo", company=self.company, role="ceo")
        self.sales = create_test_user(username="office_sales", company=self.company, role="sales")
        self.finance = create_test_user(username="office_finance", company=self.company, role="finance")
        self.other_company = create_test_company(name="Other Co")
        self.other_user = create_test_user(username="office_other", company=self.other_company, role="ceo")
        self.secretariat = Secretariat.objects.create(
            company=self.company, name="دبیرخانه مرکزی", code="OUT",
        )
        self.customer = Customer.objects.create(company=self.company, name="آژانس نمونه", balance=250000)
        self.fiscal_year = FiscalYear.objects.create(
            company=self.company, name="1404", start_date_jalali="1404/01/01",
            end_date_jalali="1404/12/29", start_date=datetime.date(2025, 3, 21),
            end_date=datetime.date(2026, 3, 20),
        )

    def draft(self, user=None, **kwargs):
        user = user or self.ceo
        data = {
            "subject": "نامه آزمایشی",
            "body": "متن",
            "correspondence_type": "outgoing",
            "secretariat_id": self.secretariat.id,
            "letter_date_jalali": "1404/09/01",
        }
        data.update(kwargs)
        recipients = data.pop("recipients", [])
        return create_correspondence(user, data, recipients=recipients)


class CorrespondenceTests(OfficeTestBase):
    def test_create_draft_and_recipients(self):
        letter = self.draft(recipients=[{
            "recipient_type": "user", "recipient_user_id": self.finance.id, "delivery_type": "action_required",
        }])
        self.assertEqual(letter.registration_status, "draft")
        self.assertIsNone(letter.registration_number)
        self.assertEqual(letter.recipients.count(), 1)

    def test_rejects_recipient_from_another_company(self):
        with self.assertRaises(OfficeError):
            self.draft(recipients=[{"recipient_type": "user", "recipient_user_id": self.other_user.id}])

    def test_registration_numbers_are_sequential_and_immutable(self):
        first = self.draft()
        second = self.draft(subject="نامه دوم")
        register_correspondence(first, self.ceo)
        register_correspondence(second, self.ceo)
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertEqual(first.registration_number, "1404/OUT/O/000001")
        self.assertEqual(second.registration_number, "1404/OUT/O/000002")
        self.assertEqual(first.registered_by, self.ceo)

        with self.assertRaises(OfficeError):
            register_correspondence(first, self.ceo)

    def test_registration_requires_secretariat(self):
        letter = create_correspondence(self.ceo, {"subject": "بدون دبیرخانه"})
        with self.assertRaises(OfficeError):
            register_correspondence(letter, self.ceo)

    def test_referral_creates_route_and_notifies(self):
        letter = self.draft()
        register_correspondence(letter, self.ceo)
        refer_correspondence(letter, self.ceo, {
            "target_type": "user", "user_id": self.finance.id,
            "route_type": "action", "instruction": "بررسی و پاسخ",
        })
        letter.refresh_from_db()
        self.assertEqual(letter.routes.count(), 1)
        self.assertEqual(letter.current_status, "in_progress")
        self.assertTrue(letter.recipients.filter(recipient_user=self.finance).exists())
        self.assertEqual(self.finance.notifications.filter(target_type="office_correspondence").count(), 1)

    def test_referral_rejects_foreign_user(self):
        letter = self.draft()
        with self.assertRaises(OfficeError):
            refer_correspondence(letter, self.ceo, {"target_type": "user", "user_id": self.other_user.id})

    def test_reply_threads_and_marks_answered(self):
        letter = self.draft(sender_type="external", sender_name="شرکت الف")
        letter.sender_user = self.sales
        letter.save(update_fields=["sender_user"])
        reply = reply_to_correspondence(letter, self.finance, "پاسخ داده شد")
        letter.refresh_from_db()
        self.assertEqual(letter.current_status, "answered")
        self.assertEqual(reply.parent_correspondence_id, letter.id)
        self.assertTrue(reply.recipients.filter(recipient_user=self.sales).exists())

    def test_archive_keeps_number(self):
        letter = self.draft()
        register_correspondence(letter, self.ceo)
        archive_correspondence(letter, self.ceo)
        letter.refresh_from_db()
        self.assertEqual(letter.current_status, "closed")
        self.assertIsNotNone(letter.archived_at)
        self.assertEqual(letter.registration_number, "1404/OUT/O/000001")

    def test_tenant_and_participant_access(self):
        letter = self.draft(user=self.sales, recipients=[{
            "recipient_type": "user", "recipient_user_id": self.finance.id,
        }])
        admin = create_test_user(username="office_admin_reader", company=self.company, role="admin")
        office_manager = create_test_user(
            username="office_ops_manager", company=self.company, role="sales", is_office_manager=True,
        )
        self.assertFalse(can_open(self.ceo, letter))  # CEO no longer sees all letters
        self.assertFalse(can_open(office_manager, letter))  # office manager no longer sees all letters
        self.assertTrue(can_open(admin, letter))  # system admin reads all
        self.assertTrue(can_open(self.sales, letter))  # author + owner
        self.assertTrue(can_open(self.finance, letter))  # recipient
        self.assertFalse(can_open(self.other_user, letter))
        self.assertEqual(visible_correspondence(self.other_user).count(), 0)
        self.assertEqual(visible_correspondence(self.ceo).count(), 0)
        self.assertEqual(visible_correspondence(office_manager).count(), 0)
        self.assertEqual(visible_correspondence(admin).count(), 1)
        self.assertEqual(visible_correspondence(self.sales).count(), 1)
        self.assertEqual(visible_correspondence(self.finance).count(), 1)

    def test_secretariat_manager_cannot_see_letters_of_other_authors(self):
        from .models import SecretariatMember

        letter = self.draft(user=self.sales)
        manager = create_test_user(
            username="office_secretariat_manager_reader", company=self.company,
            role="sales", is_office_manager=True,
        )
        SecretariatMember.objects.create(
            secretariat=self.secretariat, user=manager, is_manager=True, can_register=True,
        )
        self.assertFalse(can_open(manager, letter))
        self.assertNotIn(letter, visible_correspondence(manager))

    def test_office_manager_cannot_archive_a_letter_they_are_not_recipient_of(self):
        letter = self.draft(user=self.sales)
        register_correspondence(letter, self.ceo)
        manager = create_test_user(
            username="office_archive_manager", company=self.company, role="sales", is_office_manager=True,
        )
        self.client = APIClient()
        self.client.force_authenticate(manager)
        response = self.client.post(f"/api/v1/office/correspondence/{letter.id}/archive/", {}, format="json")
        self.assertEqual(response.status_code, 404)
        letter.refresh_from_db()
        self.assertIsNone(letter.archived_at)

    def test_staff_flag_alone_does_not_grant_read_access(self):
        letter = self.draft(user=self.sales)
        staff_user = create_test_user(
            username="office_staff_only", company=self.company, role="sales", is_staff=True,
        )
        self.assertFalse(can_open(staff_user, letter))
        self.assertNotIn(letter, visible_correspondence(staff_user))

    def test_highly_confidential_hidden_from_non_participants(self):
        letter = self.draft(user=self.sales, confidentiality="highly_confidential")
        admin = create_test_user(username="office_admin_reader2", company=self.company, role="admin")
        self.assertTrue(can_open(self.sales, letter))  # creator
        self.assertTrue(can_open(admin, letter))
        outsider = create_test_user(username="office_sales2", company=self.company, role="sales")
        self.assertFalse(can_open(outsider, letter))
        self.assertFalse(can_open(self.finance, letter))
        self.assertFalse(can_open(self.ceo, letter))
        self.assertNotIn(letter, visible_correspondence(outsider))
        self.assertNotIn(letter, visible_correspondence(self.finance))
        self.assertNotIn(letter, visible_correspondence(self.ceo))
        self.assertIn(letter, visible_correspondence(admin))

    def test_operational_doc_hidden_without_participation(self):
        creator = create_test_user(
            username="office_ops_creator", company=self.company, role="sales",
            can_manage_operational_docs=True,
        )
        letter = self.draft(
            user=creator, correspondence_type="operational_doc",
            recipients=[{"recipient_type": "user", "recipient_user_id": self.finance.id}],
        )
        viewer = create_test_user(
            username="office_ops_viewer", company=self.company, role="sales",
            can_view_operational_docs=True,
        )
        self.assertFalse(can_open(viewer, letter))
        self.assertNotIn(letter, visible_correspondence(viewer))
        self.assertTrue(can_open(self.finance, letter))

    def test_team_recipient_members_still_see_the_letter(self):
        from apps.accounts.models import Division, Team

        division = Division.objects.create(company=self.company, name="واحد")
        team = Team.objects.create(division=division, name="تیم")
        member = create_test_user(
            username="office_team_member", company=self.company, role="sales",
            division=division, team=team,
        )
        letter = self.draft(user=self.sales, recipients=[{
            "recipient_type": "team", "recipient_team_id": team.id,
        }])
        self.assertTrue(can_open(member, letter))
        self.assertIn(letter, visible_correspondence(member))


class WorkbenchAPITests(OfficeTestBase):
    def setUp(self):
        super().setUp()
        self.client = APIClient()
        self.client.force_authenticate(user=self.ceo)

    def test_workbench_counts_action_items(self):
        letter = self.draft(recipients=[{
            "recipient_type": "user", "recipient_user_id": self.finance.id, "delivery_type": "action_required",
        }])
        register_correspondence(letter, self.ceo)
        self.client.force_authenticate(user=self.finance)
        response = self.client.get("/api/v1/office/workbench/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"]["buckets"]["action"], 1)
        self.assertEqual(response.data["data"]["buckets"]["inbox"], 1)

    def test_workbench_reports_type_books_and_unread(self):
        incoming = self.draft(correspondence_type="incoming", recipients=[{
            "recipient_type": "user", "recipient_user_id": self.finance.id,
        }])
        outgoing = self.draft(correspondence_type="outgoing", subject="نامه صادره")
        register_correspondence(incoming, self.ceo)
        register_correspondence(outgoing, self.ceo)

        self.client.force_authenticate(user=self.finance)
        data = self.client.get("/api/v1/office/workbench/").data["data"]
        self.assertEqual(data["types"]["incoming"], 1)
        self.assertEqual(data["types"]["outgoing"], 0)
        self.assertEqual(data["unread"], 1)

        # Opening the letter marks it read, so the dashboard counter drops.
        self.client.get(f"/api/v1/office/correspondence/{incoming.id}/")
        data = self.client.get("/api/v1/office/workbench/").data["data"]
        self.assertEqual(data["unread"], 0)

    def test_overdue_bucket(self):
        letter = self.draft(due_at=timezone.now() - datetime.timedelta(days=2))
        register_correspondence(letter, self.ceo)
        response = self.client.get("/api/v1/office/workbench/")
        self.assertEqual(response.data["data"]["buckets"]["overdue"], 1)

    def test_create_and_register_through_api(self):
        response = self.client.post("/api/v1/office/correspondence/", {
            "subject": "درخواست تسویه", "correspondence_type": "outgoing",
            "secretariat_id": self.secretariat.id, "letter_date_jalali": "1404/09/02",
        }, format="json")
        self.assertEqual(response.status_code, 201)
        letter_id = response.data["data"]["id"]
        response = self.client.post(f"/api/v1/office/correspondence/{letter_id}/register/", {}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"]["registration_number"], "1404/OUT/O/000001")

    def test_api_hides_other_company_letter(self):
        letter = self.draft()
        self.client.force_authenticate(user=self.other_user)
        response = self.client.get(f"/api/v1/office/correspondence/{letter.id}/")
        self.assertEqual(response.status_code, 404)

    def test_module_gate(self):
        company = create_test_company(name="No Office Co", enabled_modules=["crm"])
        user = create_test_user(username="no_office", company=company, role="sales")
        self.client.force_authenticate(user=user)
        response = self.client.get("/api/v1/office/workbench/")
        self.assertEqual(response.status_code, 403)


class BusinessLinkTests(OfficeTestBase):
    def setUp(self):
        super().setUp()
        self.invoice = Invoice.objects.create(
            company=self.company, fiscal_year=self.fiscal_year, number=128, type="sales",
            date_jalali="1404/08/12", date=datetime.date(2025, 11, 3), customer=self.customer,
            subtotal=850000000, total=850000000, status="confirmed",
        )

    def test_invoice_resolution_for_finance(self):
        dto = resolve(self.company, "invoice", self.invoice.id, self.finance)
        self.assertEqual(dto["display"]["total_amount"], 850000000)
        self.assertEqual(dto["display"]["outstanding_amount"], 850000000)
        self.assertEqual(dto["links"]["invoice"], f"/erp/billing/invoices?invoice={self.invoice.id}")

    def test_sales_user_gets_no_amounts(self):
        dto = resolve(self.company, "invoice", self.invoice.id, self.sales)
        self.assertNotIn("total_amount", dto["display"])
        self.assertEqual(dto["display"]["invoice_number"], f"INV-{self.fiscal_year.id}-00128")

    def test_foreign_company_cannot_resolve(self):
        with self.assertRaises(OfficeError):
            resolve(self.other_company, "invoice", self.invoice.id, self.other_user)

    def test_letter_links_customer_and_invoice(self):
        letter = self.draft(recipients=[{
            "recipient_type": "user", "recipient_user_id": self.finance.id,
        }])
        client = APIClient()
        client.force_authenticate(user=self.finance)
        for entity_type, record_id in (("customer", self.customer.id), ("invoice", self.invoice.id)):
            response = client.post(f"/api/v1/office/correspondence/{letter.id}/business-links/", {
                "entity_type": entity_type, "source_record_id": str(record_id),
                "relationship_type": "concerns",
            }, format="json")
            self.assertEqual(response.status_code, 201)
        links = links_for(self.company, "correspondence", letter.id, self.finance)
        self.assertEqual(len(links), 2)
        self.assertTrue(all(link["state"] == "ok" for link in links))

    def test_link_to_missing_record_is_rejected(self):
        letter = self.draft()
        client = APIClient()
        client.force_authenticate(user=self.finance)
        response = client.post(f"/api/v1/office/correspondence/{letter.id}/business-links/", {
            "entity_type": "invoice", "source_record_id": "999999",
        }, format="json")
        self.assertEqual(response.status_code, 404)


class SecretariatNumberingTests(OfficeTestBase):
    """Admins and secretariat managers can shape the official number."""

    def setUp(self):
        super().setUp()
        self.client = APIClient()
        from .models import SecretariatMember

        self.manager = create_test_user(
            username="office_manager", company=self.company, role="sales",
        )
        SecretariatMember.objects.create(secretariat=self.secretariat, user=self.manager)
        self.url = f"/api/v1/office/secretariats/{self.secretariat.id}/"

    def test_manager_sets_persian_numbering_and_registers(self):
        self.client.force_authenticate(self.manager)
        response = self.client.patch(self.url, {
            "number_pattern": "{year}/{type}-{seq}/{code}",
            "sequence_padding": 4,
            "persian_digits": True,
            "type_letters": {"outgoing": "ص"},
        }, format="json")
        self.assertEqual(response.status_code, 200, response.data)

        letter = self.draft()
        register_correspondence(letter, self.manager)
        letter.refresh_from_db()
        self.assertEqual(letter.registration_number, "۱۴۰۴/ص-۰۰۰۱/OUT")

    def test_non_member_cannot_change_numbering(self):
        self.client.force_authenticate(self.sales)
        response = self.client.patch(self.url, {"persian_digits": True}, format="json")
        self.assertEqual(response.status_code, 403)

    def test_pattern_must_contain_sequence(self):
        self.client.force_authenticate(self.ceo)
        response = self.client.patch(self.url, {"number_pattern": "{year}/{code}"}, format="json")
        self.assertEqual(response.status_code, 400)


class ContractTests(OfficeTestBase):
    """Contracts are registered with an automatically issued letter."""

    def setUp(self):
        super().setUp()
        self.client = APIClient()
        self.client.force_authenticate(self.ceo)
        self.url = "/api/v1/office/contracts/"

    def payload(self, **kwargs):
        data = {
            "title": "حمل بار",
            "counterparty": "شرکت نمونه",
            "contract_number": "CN-101",
            "amount": "2500000",
            "currency": "IRR",
            "start_date_jalali": "1404/02/01",
            "end_date_jalali": "1404/12/01",
            "secretariat_id": self.secretariat.id,
        }
        data.update(kwargs)
        return data

    def test_contract_issues_registered_letter(self):
        response = self.client.post(self.url, self.payload(), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        data = response.data["data"]
        self.assertEqual(data["registration_status"], "registered")
        self.assertEqual(data["letter_number"], "1404/OUT/C/000001")

        letter = Correspondence.objects.get(pk=data["letter_id"])
        self.assertEqual(letter.correspondence_type, "contract")
        self.assertEqual(letter.subject, "قرارداد حمل بار")
        self.assertIn("شرکت نمونه", letter.body)
        self.assertIn("2,500,000", letter.body)

    def test_contract_requires_core_fields(self):
        response = self.client.post(self.url, {"title": "", "counterparty": ""}, format="json")
        self.assertEqual(response.status_code, 400)

    def test_contracts_are_company_scoped(self):
        self.client.post(self.url, self.payload(title="قرارداد من"), format="json")
        self.client.force_authenticate(self.other_user)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"], [])

    def test_contracts_are_searchable(self):
        self.client.post(self.url, self.payload(), format="json")
        response = self.client.get(self.url, {"q": "نمونه"})
        self.assertEqual(len(response.data["data"]), 1)


class DeleteLetterTests(OfficeTestBase):
    """Deleting a registered letter frees its number for the next letter."""

    def setUp(self):
        super().setUp()
        self.client = APIClient()
        from .models import SecretariatMember

        self.member = create_test_user(username="office_deleter", company=self.company, role="sales")
        SecretariatMember.objects.create(
            secretariat=self.secretariat, user=self.member, can_register=True, is_manager=True,
        )
        self.registrar_only = create_test_user(username="office_registrar_only", company=self.company, role="sales")
        SecretariatMember.objects.create(
            secretariat=self.secretariat, user=self.registrar_only, can_register=True, is_manager=False,
        )

    def test_manager_deletes_and_number_is_reused(self):
        letter = self.draft(recipients=[{
            "recipient_type": "user", "recipient_user_id": self.member.id,
        }])
        register_correspondence(letter, self.member)
        letter.refresh_from_db()
        number = letter.registration_number

        self.client.force_authenticate(self.member)
        response = self.client.delete(f"/api/v1/office/correspondence/{letter.id}/delete/")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(Correspondence.objects.filter(pk=letter.id).exists())

        follow_up = self.draft(subject="نامهٔ بعدی")
        register_correspondence(follow_up, self.member)
        follow_up.refresh_from_db()
        self.assertEqual(follow_up.registration_number, number)

    def test_non_member_cannot_delete(self):
        letter = self.draft(user=self.sales)
        self.client.force_authenticate(self.sales)
        response = self.client.delete(f"/api/v1/office/correspondence/{letter.id}/delete/")
        self.assertEqual(response.status_code, 403)
        self.assertTrue(Correspondence.objects.filter(pk=letter.id).exists())

    def test_only_admin_and_secretariat_manager_can_delete_registered_letter(self):
        letter = self.draft(user=self.sales)
        register_correspondence(letter, self.member)
        letter.refresh_from_db()

        # Regular registrar is not a participant, so the letter is hidden.
        self.client.force_authenticate(self.registrar_only)
        res_reg = self.client.delete(f"/api/v1/office/correspondence/{letter.id}/delete/")
        self.assertEqual(res_reg.status_code, 404)

        # CEO no longer sees every letter, so a non-participant CEO gets 404.
        self.client.force_authenticate(self.ceo)
        res_ceo = self.client.delete(f"/api/v1/office/correspondence/{letter.id}/delete/")
        self.assertEqual(res_ceo.status_code, 404)

        # Admin CAN delete registered letter
        admin_user = create_test_user(username="office_admin_deleter", company=self.company, role="admin")
        self.client.force_authenticate(admin_user)
        detail = self.client.get(f"/api/v1/office/correspondence/{letter.id}/")
        self.assertTrue(detail.data["data"]["can_delete"])
        res_admin = self.client.delete(f"/api/v1/office/correspondence/{letter.id}/delete/")
        self.assertEqual(res_admin.status_code, 200)
        self.assertFalse(Correspondence.objects.filter(pk=letter.id).exists())


class UnitScopedTagsAndCircularsTests(OfficeTestBase):
    """Tags are unit-scoped except for CEO, Finance and Deputy; circulars follow recipients."""

    def setUp(self):
        super().setUp()
        from apps.accounts.models import CustomRole, Division, Team
        from .models import OfficeTag

        self.client = APIClient()
        self.div = Division.objects.create(company=self.company, name="عملیات")
        self.team_a = Team.objects.create(division=self.div, name="تیم الف")
        self.team_b = Team.objects.create(division=self.div, name="تیم ب")

        self.user_a1 = create_test_user(username="unit_a1", company=self.company, role="sales", division=self.div, team=self.team_a, can_manage_circulars=True)
        self.user_a2 = create_test_user(username="unit_a2", company=self.company, role="sales", division=self.div, team=self.team_a)
        self.user_b1 = create_test_user(username="unit_b1", company=self.company, role="sales", division=self.div, team=self.team_b, can_manage_circulars=True)

        CustomRole.objects.get_or_create(value="deputy", defaults={"label": "قائم مقام"})
        self.deputy = create_test_user(username="deputy_u", company=self.company, role="deputy")
        self.finance_mgr = create_test_user(username="fin_u", company=self.company, role="finance")

        self.tag_a = OfficeTag.objects.create(company=self.company, category="general", name="برچسب واحد الف", created_by=self.user_a1)
        self.tag_b = OfficeTag.objects.create(company=self.company, category="general", name="برچسب واحد ب", created_by=self.user_b1)

        self.circ_a = create_correspondence(
            self.user_a1,
            {"subject": "بخشنامه تیم الف", "correspondence_type": "circular", "secretariat_id": self.secretariat.id},
            recipients=[{"recipient_type": "team", "recipient_team_id": self.team_a.id}],
        )
        self.circ_a.registration_status = "registered"
        self.circ_a.save(update_fields=["registration_status"])

        self.circ_b = create_correspondence(
            self.user_b1,
            {"subject": "بخشنامه تیم ب", "correspondence_type": "circular", "secretariat_id": self.secretariat.id},
            recipients=[{"recipient_type": "team", "recipient_team_id": self.team_b.id}],
        )
        self.circ_b.registration_status = "registered"
        self.circ_b.save(update_fields=["registration_status"])

    def test_tags_are_unit_scoped_for_regular_users_and_global_for_ceo_finance_deputy(self):
        self.client.force_authenticate(self.user_a2)
        res_a = self.client.get("/api/v1/office/tags/")
        self.assertEqual(res_a.status_code, 200)
        names_a = [t["name"] for t in res_a.data["data"]]
        self.assertIn("برچسب واحد الف", names_a)
        self.assertNotIn("برچسب واحد ب", names_a)

        for privileged_user in (self.ceo, self.finance_mgr, self.deputy):
            self.client.force_authenticate(privileged_user)
            res = self.client.get("/api/v1/office/tags/")
            names = [t["name"] for t in res.data["data"]]
            self.assertIn("برچسب واحد الف", names)
            self.assertIn("برچسب واحد ب", names)

    def test_circulars_are_visible_to_recipient_unit_and_admin_only(self):
        self.client.force_authenticate(self.user_a2)
        res_a = self.client.get("/api/v1/office/correspondence/", {"type": "circular"})
        subjects_a = [c["subject"] for c in res_a.data["data"]]
        self.assertIn("بخشنامه تیم الف", subjects_a)
        self.assertNotIn("بخشنامه تیم ب", subjects_a)

        for outsider in (self.ceo, self.finance_mgr, self.deputy):
            self.client.force_authenticate(outsider)
            res = self.client.get("/api/v1/office/correspondence/", {"type": "circular"})
            subjects = [c["subject"] for c in res.data["data"]]
            self.assertNotIn("بخشنامه تیم الف", subjects)
            self.assertNotIn("بخشنامه تیم ب", subjects)

        admin = create_test_user(username="circular_admin", company=self.company, role="admin")
        self.client.force_authenticate(admin)
        res = self.client.get("/api/v1/office/correspondence/", {"type": "circular"})
        subjects = [c["subject"] for c in res.data["data"]]
        self.assertIn("بخشنامه تیم الف", subjects)
        self.assertIn("بخشنامه تیم ب", subjects)
