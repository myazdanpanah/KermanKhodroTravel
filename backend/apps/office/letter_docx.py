"""Render an official Office letter as an editable Word (.docx) file.

Uses the same normalized letterhead design as the PDF renderer so the exported
Word file follows the element order and text of the letter print layout.
"""

from __future__ import annotations

import base64
import html as html_lib
import re
from io import BytesIO
from typing import Any

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt

from apps.billing.models import CompanySettings
from apps.billing.services.normalize import gregorian_to_persian, to_persian_digits

from .letter_pdf import (
    build_hotel_reservation_html,
    get_reservation_stamp_data_uri,
    is_debt_declaration_letter,
    normalize_letter_design,
    resolve_org_signatories,
)

ALIGN_MAP = {
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
}


def _set_font(run, size_pt: float, bold: bool = False) -> None:
    run.font.name = "Vazirmatn"
    run.font.size = Pt(size_pt)
    run.font.bold = bold
    rpr = run._element.get_or_add_rPr()
    fonts = rpr.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.append(fonts)
    fonts.set(qn("w:cs"), "B Nazanin")


def _rtl_paragraph(doc, align: str = "right", space_after: float = 4):
    paragraph = doc.add_paragraph()
    paragraph.alignment = ALIGN_MAP.get(align, WD_ALIGN_PARAGRAPH.RIGHT)
    ppr = paragraph._p.get_or_add_pPr()
    bidi = OxmlElement("w:bidi")
    ppr.append(bidi)
    paragraph.paragraph_format.space_after = Pt(space_after)
    return paragraph


def _write_lines(doc, text: str, *, size: float = 12, bold: bool = False, align: str = "right") -> None:
    lines = [line.strip() for line in str(text or "").splitlines() if line.strip()]
    if not lines:
        return
    for line in lines:
        paragraph = _rtl_paragraph(doc, align)
        run = paragraph.add_run(line)
        _set_font(run, size, bold)


def _decode_data_uri(uri: str) -> BytesIO | None:
    if not uri or not uri.startswith("data:") or ";base64," not in uri:
        return None
    try:
        raw = base64.b64decode(uri.split(";base64,", 1)[1])
    except (ValueError, TypeError):
        return None
    return BytesIO(raw) if raw else None


def _html_text(raw: str) -> str:
    text = re.sub(r"<br\s*/?>", "\n", raw or "", flags=re.IGNORECASE)
    text = re.sub(r"</(p|div|tr|li|h[1-6])>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    return html_lib.unescape(text)


def _add_image(paragraph, uri: str, width_mm: float, height_mm: float) -> bool:
    stream = _decode_data_uri(uri)
    if stream is None:
        return False
    try:
        paragraph.add_run().add_picture(stream, width=Mm(width_mm), height=Mm(height_mm))
        return True
    except Exception:  # noqa: BLE001 — a bad image must not break the export
        return False


def render_letter_docx_bytes(
    letter,
    overrides: dict[str, Any] | None = None,
    allowed_signature_user_ids: set[int] | None = None,
) -> bytes:
    """Render the letter into an editable .docx document."""
    overrides = overrides or {}
    company_settings = CompanySettings.load()
    base_cfg = normalize_letter_design(company_settings.letterhead_config)
    cfg = normalize_letter_design({**base_cfg, **overrides})
    elements = sorted(
        cfg["elements"],
        key=lambda el: (float(el.get("y") or 0), -float(el.get("x") or 0)),
    )

    reg_num = letter.registration_number or "پیش‌نویس"
    reg_num_fa = to_persian_digits(reg_num)
    letter_date_j = letter.letter_date_jalali or (
        gregorian_to_persian(letter.letter_date)
        if letter.letter_date
        else gregorian_to_persian(letter.created_at.date())
    )
    letter_date_fa = to_persian_digits(letter_date_j)

    att_count = letter.attachments.count()
    att_text = f"{to_persian_digits(att_count)} برگ" if att_count else "ندارد"

    _, org_signatories = resolve_org_signatories(
        letter, company_settings, allowed_signature_user_ids=allowed_signature_user_ids,
    )
    is_debt_letter = is_debt_declaration_letter(letter)
    default_fin_sig = next((s for s in org_signatories if s.get("is_finance_manager")), None)
    sig_key = str(overrides.get("signatory_key") or (default_fin_sig["key"] if (is_debt_letter and default_fin_sig) else "ceo"))
    matched_sig = next((s for s in org_signatories if s["key"] == sig_key), org_signatories[0])
    sig_name = str(overrides.get("signatory_name") or matched_sig["name"])
    sig_pos = str(overrides.get("signatory_position") or (
        "مدیر مالی و اداری" if (is_debt_letter and matched_sig.get("is_finance_manager")) else matched_sig["position"]
    ))

    company_name = company_settings.company_name or "شرکت خدمات مسافرت هوایی، جهانگردی و زیارتی کرمان خودرو"
    reg_no_fa = to_persian_digits(company_settings.registration_number or "")
    nat_id_fa = to_persian_digits(company_settings.national_id or "")
    addr_str = company_settings.address or ""
    postal_fa = to_persian_digits(company_settings.postal_code or "")
    phone_fa = to_persian_digits(company_settings.phone or "")

    placeholders = {
        "number": reg_num_fa,
        "date": letter_date_fa,
        "attachments": att_text,
        "subject": letter.subject or "",
        "company_name": company_name,
        "signatory_name": sig_name,
        "signatory_position": sig_pos,
    }

    extra_data = overrides.get("extra_data")
    if not isinstance(extra_data, dict):
        extra_data = getattr(letter, "extra_data", None) or {}
    hotel_res = extra_data.get("hotel_reservation") if isinstance(extra_data, dict) else None
    has_hotel_res = isinstance(hotel_res, dict) and bool(hotel_res)

    doc = Document()
    section = doc.sections[0]
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    section.top_margin = Mm(18)
    section.bottom_margin = Mm(18)
    section.left_margin = Mm(20)
    section.right_margin = Mm(20)
    body_element = section._sectPr
    bidi = OxmlElement("w:bidi")
    body_element.append(bidi)

    normal = doc.styles["Normal"]
    normal.font.name = "Vazirmatn"
    normal.font.size = Pt(12)
    normal._element.get_or_add_rPr().get_or_add_rFonts().set(qn("w:cs"), "B Nazanin")

    use_bg = overrides.get("use_letterhead_bg")
    if use_bg is None:
        use_bg = bool(company_settings.letterhead_path)
    letterhead_uri = _data_uri_for_path(company_settings.letterhead_path)

    logo_uri = _data_uri_for_path(company_settings.logo_path)
    stamp_uri = _data_uri_for_path(company_settings.stamp_path)
    # Client-supplied signature images are ignored: only a signature the user may
    # see on this letter (own or granted through a signature route) is printed.
    sig_uri = str(matched_sig.get("signature_data_uri") or "")
    ceo_signature_allowed = allowed_signature_user_ids is None or (
        matched_sig.get("user_id") is not None
        and matched_sig.get("user_id") in allowed_signature_user_ids
    )
    if not sig_uri and sig_key == "ceo" and ceo_signature_allowed:
        sig_uri = _data_uri_for_path(company_settings.signature_path)

    wrote_bg = False
    for el in elements:
        if not el.get("show", True):
            continue
        etype = el["type"]
        fs = float(el.get("fontSize") or 12)
        bold = bool(el.get("bold"))
        align = str(el.get("align") or "right")

        if use_bg and letterhead_uri and etype in ("header_info", "footer_info", "bismillah", "line"):
            if etype in ("header_info", "footer_info", "bismillah") and not el.get("force_on_bg"):
                continue

        if etype == "bismillah":
            if use_bg and letterhead_uri and not wrote_bg:
                pass  # background is drawn once below the text
            _write_lines(doc, "« به نام خدا »", size=fs, bold=bold, align="center")
        elif etype == "header_info":
            paragraph = _rtl_paragraph(doc, align="right")
            if logo_uri:
                _add_image(paragraph, logo_uri, 26, 15)
            run = paragraph.add_run(company_name)
            _set_font(run, 13, True)
            subtitle = _rtl_paragraph(doc, align="right", space_after=2)
            run = subtitle.add_run("سامانه یکپارچه اتوماسیون و مکاتبات اداری")
            _set_font(run, 9)
            if reg_no_fa:
                meta = _rtl_paragraph(doc, align="right")
                run = meta.add_run(f"شماره ثبت: {reg_no_fa} · شناسه ملی: {nat_id_fa or '—'}")
                _set_font(run, 8.5)
        elif etype == "reg_number":
            _write_lines(doc, f"شماره: {reg_num_fa}", size=fs, bold=True, align=align)
        elif etype == "letter_date":
            _write_lines(doc, f"تاریخ: {letter_date_fa}", size=fs, bold=True, align=align)
        elif etype == "attachments":
            _write_lines(doc, f"پیوست: {att_text}", size=fs, align=align)
        elif etype == "subject":
            _write_lines(doc, letter.subject or "", size=fs, bold=True, align=align)
            border = _rtl_paragraph(doc, space_after=6)
            ppr = border._p.get_or_add_pPr()
            pbdr = OxmlElement("w:pBdr")
            bottom = OxmlElement("w:bottom")
            bottom.set(qn("w:val"), "single")
            bottom.set(qn("w:sz"), "6")
            bottom.set(qn("w:space"), "1")
            bottom.set(qn("w:color"), "CBD5E1")
            pbdr.append(bottom)
            ppr.append(pbdr)
        elif etype == "body":
            if has_hotel_res:
                html = build_hotel_reservation_html(hotel_res, get_reservation_stamp_data_uri())
                body_text = _html_text(html).strip()
            else:
                body_text = letter.body or ""
            _write_lines(doc, body_text, size=fs, bold=bold, align="justify")
        elif etype == "signatory":
            if has_hotel_res and not overrides.get("show_signatory_with_hotel"):
                continue
            raw_sig_text = el.get("text")
            if raw_sig_text is None or str(raw_sig_text).strip() == "":
                raw_sig_text = "با احترام و آرزوی توفیق\n{company_name}\n{signatory_name}\n{signatory_position}"
            sig_txt = str(raw_sig_text)
            for k, v in placeholders.items():
                sig_txt = sig_txt.replace(f"{{{k}}}", v)
            _write_lines(doc, sig_txt, size=fs, bold=bold, align=align)
        elif etype == "stamp_signature":
            if has_hotel_res and not overrides.get("show_signatory_with_hotel"):
                continue
            mode = str(el.get("text") or "both").strip().lower()
            paragraph = _rtl_paragraph(doc, align="center", space_after=6)
            if mode in ("both", "signature") and sig_uri:
                _add_image(paragraph, sig_uri, 28, 20)
            if mode in ("both", "stamp") and stamp_uri:
                _add_image(paragraph, stamp_uri, 28, 28)
        elif etype == "footer_info":
            parts = [
                p for p in [
                    addr_str,
                    f"کد پستی: {postal_fa}" if postal_fa else "",
                    f"تلفن: {phone_fa}" if phone_fa else "",
                ] if p
            ]
            _write_lines(doc, " · ".join(parts), size=fs, align="center")
        elif etype == "text":
            txt = str(el.get("text") or "")
            for k, v in placeholders.items():
                txt = txt.replace(f"{{{k}}}", v)
            _write_lines(doc, txt, size=fs, bold=bold, align=align)

    if use_bg and letterhead_uri and not wrote_bg:
        stream = _decode_data_uri(letterhead_uri)
        if stream is not None:
            try:
                doc.sections[0].header.add_paragraph().add_run().add_picture(stream, width=Mm(210), height=Mm(297))
            except Exception:  # noqa: BLE001
                pass

    buffer = BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


def _data_uri_for_path(path_value) -> str:
    """Build a data URI for a stored company asset, or return ''."""
    if not path_value:
        return ""
    try:
        from apps.billing.services.generation import _data_uri

        return _data_uri(path_value) or ""
    except Exception:  # noqa: BLE001
        return ""
