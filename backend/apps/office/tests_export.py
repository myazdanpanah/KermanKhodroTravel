"""Office Word (.docx) export tests."""

import io
import zipfile

from rest_framework.test import APIClient

from .models import Correspondence
from .services import register_correspondence
from .tests import OfficeTestBase


class LetterDocxExportTests(OfficeTestBase):
    def setUp(self):
        super().setUp()
        self.client = APIClient()
        self.client.force_authenticate(self.ceo)

    def _document_xml(self, payload: bytes) -> str:
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            return archive.read("word/document.xml").decode("utf-8")

    def test_exports_valid_docx_with_subject_and_body(self):
        letter = self.draft(subject="صورت‌جلسه هماهنگی", body="متن نامه برای خروجی ورد")
        register_correspondence(letter, self.ceo)
        response = self.client.get(f"/api/v1/office/correspondence/{letter.id}/docx/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response["Content-Type"],
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        )
        self.assertIn("attachment;", response["Content-Disposition"])
        self.assertIn("letter_1404-OUT-O-000001.docx", response["Content-Disposition"])
        self.assertEqual(response["Cache-Control"], "private, no-store")
        payload = b"".join(response.streaming_content)
        self.assertTrue(payload.startswith(b"PK"))
        xml = self._document_xml(payload)
        self.assertIn("صورت‌جلسه هماهنگی", xml)
        self.assertIn("متن نامه برای خروجی ورد", xml)

    def test_letter_print_body_first_line_has_no_left_shift(self):
        from .letter_pdf import build_letter_html

        letter = self.draft(body="خط اول نامه\nخط دوم نامه")
        html = build_letter_html(letter)
        self.assertNotIn("text-indent:10mm", html)
        self.assertIn("text-indent:0", html)
        self.assertIn("خط اول نامه<br>خط دوم نامه", html)

    def test_user_without_access_cannot_export_docx(self):
        letter = self.draft(user=self.sales)
        response = APIClient().get(f"/api/v1/office/correspondence/{letter.id}/docx/")
        self.assertIn(response.status_code, (401, 403))
        outsider = APIClient()
        outsider.force_authenticate(self.finance)
        response = outsider.get(f"/api/v1/office/correspondence/{letter.id}/docx/")
        self.assertEqual(response.status_code, 404)
        self.assertTrue(Correspondence.objects.filter(pk=letter.id).exists())
