"""
Official Correspondence Letterhead Designer defaults & HTML-to-PDF renderer.

Uses the exact same millimeter-based A4 coordinate system (210 x 297 mm) as the
visual Drag-and-Drop editor on the frontend so exported PDFs and instant prints
match the canvas placement accurately.
"""

from __future__ import annotations

import base64
import copy
import html as html_lib
import re
from pathlib import Path
from typing import Any

from apps.accounts.models import CustomRole, Division, Team, User
from apps.billing.models import CompanySettings
from apps.billing.services.generation import (
    _data_uri,
    _embedded_font_faces,
    html_to_pdf,
)
from apps.billing.services.normalize import gregorian_to_persian, to_persian_digits

LETTER_PAGE_W_MM = 210
LETTER_PAGE_H_MM = 297


def default_letter_elements(cfg: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Build the default A4 portrait element list, honouring legacy margin fields if present."""
    cfg = cfg or {}
    num_top = float(cfg.get("number_top_mm", 26))
    num_left = float(cfg.get("number_left_mm", 20))
    date_top = float(cfg.get("date_top_mm", 34))
    date_left = float(cfg.get("date_left_mm", num_left))
    att_top = float(cfg.get("attachment_top_mm", 42))
    att_left = float(cfg.get("attachment_left_mm", num_left))
    side = float(cfg.get("body_margin_side_mm", 24))
    body_top = float(cfg.get("body_margin_top_mm", 62))
    body_bottom = float(cfg.get("body_margin_bottom_mm", 35))
    font_size_pt = float(cfg.get("font_size_pt", 12))
    line_height = float(cfg.get("line_height", 2.1))
    content_w = max(80.0, LETTER_PAGE_W_MM - 2 * side)
    body_h = max(60.0, LETTER_PAGE_H_MM - (body_top + 14) - body_bottom - 52)

    return [
        {
            "id": "bismillah",
            "type": "bismillah",
            "label": "به نام خدا",
            "x": 75,
            "y": 12,
            "w": 60,
            "h": 7,
            "show": True,
            "fontSize": 11,
            "bold": True,
            "align": "center",
            "color": "#334155",
        },
        {
            "id": "header_info",
            "type": "header_info",
            "label": "مشخصات سربرگ پیش‌فرض",
            "x": 85,
            "y": 20,
            "w": 105,
            "h": 24,
            "show": True,
            "fontSize": 11,
            "bold": True,
            "align": "right",
            "color": "#0f172a",
        },
        {
            "id": "reg_number",
            "type": "reg_number",
            "label": "شماره نامه",
            "x": num_left,
            "y": num_top,
            "w": 58,
            "h": 7,
            "show": True,
            "fontSize": 11,
            "bold": True,
            "align": "right",
            "color": "#111827",
        },
        {
            "id": "letter_date",
            "type": "letter_date",
            "label": "تاریخ نامه",
            "x": date_left,
            "y": date_top,
            "w": 58,
            "h": 7,
            "show": True,
            "fontSize": 11,
            "bold": True,
            "align": "right",
            "color": "#111827",
        },
        {
            "id": "attachments",
            "type": "attachments",
            "label": "پیوست",
            "x": att_left,
            "y": att_top,
            "w": 58,
            "h": 7,
            "show": True,
            "fontSize": 11,
            "bold": False,
            "align": "right",
            "color": "#111827",
        },
        {
            "id": "header_line",
            "type": "line",
            "label": "خط جداکننده سربرگ",
            "x": side,
            "y": max(50, body_top - 10),
            "w": content_w,
            "h": 2,
            "show": True,
            "color": "#1e293b",
            "thickness": 1.5,
        },
        {
            "id": "subject",
            "type": "subject",
            "label": "عنوان / موضوع نامه",
            "x": side,
            "y": body_top,
            "w": content_w,
            "h": 11,
            "show": True,
            "fontSize": 13,
            "bold": True,
            "align": "right",
            "color": "#0f172a",
        },
        {
            "id": "body",
            "type": "body",
            "label": "متن نامه",
            "x": side,
            "y": body_top + 14,
            "w": content_w,
            "h": round(body_h, 1),
            "show": True,
            "fontSize": font_size_pt,
            "bold": False,
            "align": "justify",
            "color": "#111827",
            "lineHeight": line_height,
        },
        {
            "id": "signatory",
            "type": "signatory",
            "label": "متن صاحب امضا",
            "x": side,
            "y": 214,
            "w": 72,
            "h": 26,
            "show": True,
            "fontSize": 11,
            "bold": True,
            "align": "center",
            "color": "#111827",
            "text": "با احترام و آرزوی توفیق\n{company_name}\n{signatory_name}\n{signatory_position}",
        },
        {
            "id": "stamp_signature",
            "type": "stamp_signature",
            "label": "باکس مهر و امضا",
            "x": side,
            "y": 241,
            "w": 68,
            "h": 28,
            "show": True,
            "fontSize": 10,
            "bold": False,
            "align": "center",
            "color": "#475569",
            "text": "both",
        },
        {
            "id": "footer_info",
            "type": "footer_info",
            "label": "پابرگ (نشانی و تلفن)",
            "x": side,
            "y": 276,
            "w": content_w,
            "h": 12,
            "show": True,
            "fontSize": 9,
            "bold": False,
            "align": "center",
            "color": "#64748b",
        },
    ]


def normalize_letter_design(cfg: dict[str, Any] | None) -> dict[str, Any]:
    """Ensure letterhead_config always contains a valid normalized `elements` array."""
    raw = dict(cfg or {})
    defaults = default_letter_elements(raw)
    default_by_id = {el["id"]: el for el in defaults}

    raw_elements = raw.get("elements")
    if not isinstance(raw_elements, list) or not raw_elements:
        elements = defaults
    else:
        elements = []
        seen_ids = set()
        for idx, item in enumerate(raw_elements):
            if not isinstance(item, dict):
                continue
            eid = str(item.get("id") or f"el_{idx}")
            base = copy.deepcopy(default_by_id.get(eid, {}))
            el = {**base, **item, "id": eid}
            el["type"] = str(el.get("type") or "text")
            el["label"] = str(el.get("label") or eid)
            el["x"] = max(0.0, min(LETTER_PAGE_W_MM - 5.0, float(el.get("x", 20))))
            el["y"] = max(0.0, min(LETTER_PAGE_H_MM - 4.0, float(el.get("y", 20))))
            el["w"] = max(8.0, min(LETTER_PAGE_W_MM - el["x"], float(el.get("w", 50))))
            el["h"] = max(2.0, min(LETTER_PAGE_H_MM - el["y"], float(el.get("h", 10))))
            el["show"] = bool(el.get("show", True))
            elements.append(el)
            seen_ids.add(eid)
        for d in defaults:
            if d["id"] not in seen_ids:
                elements.append(d)

    return {
        "number_top_mm": float(raw.get("number_top_mm", 26)),
        "number_left_mm": float(raw.get("number_left_mm", 20)),
        "date_top_mm": float(raw.get("date_top_mm", 34)),
        "date_left_mm": float(raw.get("date_left_mm", 20)),
        "attachment_top_mm": float(raw.get("attachment_top_mm", 42)),
        "attachment_left_mm": float(raw.get("attachment_left_mm", 20)),
        "body_margin_top_mm": float(raw.get("body_margin_top_mm", 62)),
        "body_margin_bottom_mm": float(raw.get("body_margin_bottom_mm", 35)),
        "body_margin_side_mm": float(raw.get("body_margin_side_mm", 24)),
        "font_family": str(raw.get("font_family") or "'B Nazanin', 'BNazanin', 'Vazirmatn', Tahoma, sans-serif"),
        "font_size_pt": float(raw.get("font_size_pt", 12)),
        "line_height": float(raw.get("line_height", 2.1)),
        "show_header_banner": bool(raw.get("show_header_banner", True)),
        "show_footer_banner": bool(raw.get("show_footer_banner", True)),
        "elements": elements,
    }


def _user_signature_path(user: User | None) -> str:
    """Return local file path for a User's uploaded signature image if it exists."""
    if user is None:
        return ""
    sig = getattr(user, "signature", None)
    if not sig:
        return ""
    try:
        path = sig.path
        if path and Path(path).exists():
            return path
    except Exception:
        pass
    return ""


def _user_signature_data_uri(user: User | None) -> str:
    """Return base64 data URI for a User's uploaded signature image if available."""
    if user is None:
        return ""
    sig = getattr(user, "signature", None)
    if not sig:
        return ""
    try:
        name = (sig.name or "").lower()
        mime = "image/jpeg" if name.endswith((".jpg", ".jpeg")) else "image/png"
        with sig.open("rb") as fp:
            raw = fp.read()
        if raw:
            return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"
    except Exception:
        path = _user_signature_path(user)
        if path:
            return _data_uri(path)
    return ""


def resolve_finance_manager(company=None) -> tuple[User | None, str, str, str]:
    """
    Resolve the company's Finance Manager user along with name, signature path, and data URI.
    Matches dedicated finance manager roles, CustomRoles labeled as finance manager,
    finance-approver users, or division managers of a finance unit.
    """
    qs = User.objects.filter(is_active=True)
    if company is not None:
        scoped = qs.filter(company=company)
        if scoped.exists():
            qs = scoped

    fin_roles = ["financial_manager", "finance_manager"]
    for cr in CustomRole.objects.filter(is_active=True):
        lbl = (cr.label or "").strip()
        if "مالی" in lbl and ("مدیر" in lbl or "سرپرست" in lbl or "مسئول" in lbl):
            fin_roles.append(cr.value)

    fin_user = qs.filter(role__in=fin_roles).order_by("id").first()
    if fin_user is None:
        fin_user = qs.filter(role="finance", can_approve=True).order_by("id").first()
    if fin_user is None:
        fin_div = Division.objects.filter(
            manager__isnull=False, name__icontains="مالی",
        )
        if company is not None:
            fin_div = fin_div.filter(company=company)
        div_obj = fin_div.select_related("manager").first()
        if div_obj and div_obj.manager and div_obj.manager.is_active:
            fin_user = div_obj.manager
    if fin_user is None:
        fin_user = qs.filter(department__icontains="مدیر مالی").order_by("id").first()
    if fin_user is None:
        fin_user = qs.filter(department__icontains="مالی و اداری").order_by("id").first()
    if fin_user is None:
        fin_user = qs.filter(role="finance").order_by("id").first()

    if fin_user is None:
        return None, "", "", ""
    fin_name = (fin_user.get_full_name() or fin_user.username).strip()
    return fin_user, fin_name, _user_signature_path(fin_user), _user_signature_data_uri(fin_user)


def is_debt_declaration_letter(letter) -> bool:
    """Detect official debt declaration / invoice settlement demand letters (نامه اعلام بدهی)."""
    if not letter:
        return False
    subj = (getattr(letter, "subject", "") or "").strip()
    body = (getattr(letter, "body", "") or "").strip()
    debt_keywords = (
        "اعلام بدهی",
        "اعلامیه بدهی",
        "درخواست واریز بدهی",
        "اعلام صورت‌حساب و درخواست",
        "ارسال صورت‌حساب و درخواست واریز بدهی",
        "تسویه بدهی",
    )
    return any(kw in subj for kw in debt_keywords) or ("واریز بدهی" in body and "صورت‌حساب" in body)


def resolve_org_signatories(
    letter,
    company_settings: CompanySettings,
    allowed_signature_user_ids: set[int] | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    """Build dynamic signatories list from organizational Users, CustomRoles, Divisions & Teams.

    When ``allowed_signature_user_ids`` is given, only those users' signature
    images are attached; other signatories keep their name and position only.
    """
    allowed_ids = (
        None if allowed_signature_user_ids is None else set(allowed_signature_user_ids)
    )

    def signature_for(user: User | None) -> str:
        if user is None:
            return ""
        if allowed_ids is not None and user.id not in allowed_ids:
            return ""
        return _user_signature_data_uri(user)
    role_fa_labels = {
        "ceo": "مدیرعامل",
        "chairman": "رئیس هیئت مدیره",
        "deputy": "قائم‌مقام مدیرعامل",
        "vice_ceo": "قائم‌مقام مدیرعامل",
        "deputy_ceo": "قائم‌مقام مدیرعامل",
        "ghaem_magham": "قائم‌مقام مدیرعامل",
        "finance": "امور مالی",
        "financial_manager": "مدیر بخش مالی",
        "finance_manager": "مدیر بخش مالی",
        "sales": "واحد فروش",
        "admin": "مدیر سیستم",
        "shareholder": "سهام‌دار",
    }
    for cr in CustomRole.objects.filter(is_active=True):
        if cr.value and cr.label:
            role_fa_labels[cr.value] = cr.label

    company_users_qs = User.objects.filter(is_active=True)
    if getattr(letter, "company_id", None):
        scoped = company_users_qs.filter(company_id=letter.company_id)
        if scoped.exists():
            company_users_qs = scoped

    managed_div_by_user: dict[int, list[str]] = {}
    for d in Division.objects.filter(manager__isnull=False).values("manager_id", "name"):
        managed_div_by_user.setdefault(d["manager_id"], []).append(d["name"])

    managed_team_by_user: dict[int, list[str]] = {}
    for t in Team.objects.filter(manager__isnull=False).values("manager_id", "name"):
        managed_team_by_user.setdefault(t["manager_id"], []).append(t["name"])

    org_signatories: list[dict[str, Any]] = []
    seen_user_ids: set[int] = set()

    # 1. CEO
    ceo_user = company_users_qs.filter(role="ceo").first()
    ceo_name = (
        (ceo_user.get_full_name() or ceo_user.username).strip()
        if ceo_user
        else (company_settings.manager_name or "")
    )
    ceo_pos = (
        ((ceo_user.department or "").strip() if ceo_user else "")
        or company_settings.manager_position
        or "مدیرعامل و عضو هیئت مدیره"
    )
    if ceo_user:
        seen_user_ids.add(ceo_user.id)
    ceo_sig_uri = signature_for(ceo_user)
    # The company signature file counts as the CEO's signature, so it is shown
    # only when the viewer is allowed to see the CEO's signature on this letter.
    ceo_signature_allowed = allowed_ids is None or (
        ceo_user is not None and ceo_user.id in allowed_ids
    )
    if not ceo_sig_uri and ceo_signature_allowed:
        ceo_sig_uri = _data_uri(company_settings.signature_path)
    org_signatories.append({
        "key": "ceo",
        "title": "مدیرعامل",
        "name": ceo_name or "مدیرعامل",
        "position": ceo_pos if "مدیرعامل" in ceo_pos else f"مدیرعامل ({ceo_pos})",
        "user_id": ceo_user.id if ceo_user else None,
        "signature_data_uri": ceo_sig_uri,
        "is_finance_manager": False,
    })

    # 2. Chairman of Board
    chairman_user = company_users_qs.filter(role="chairman").first()
    if chairman_user:
        seen_user_ids.add(chairman_user.id)
        chairman_name = (chairman_user.get_full_name() or chairman_user.username).strip()
        chairman_pos = (chairman_user.department or "").strip() or "رئیس هیئت مدیره"
    else:
        chairman_name = "رئیس هیئت مدیره"
        chairman_pos = "رئیس هیئت مدیره"
    org_signatories.append({
        "key": "chairman",
        "title": "رئیس هیئت مدیره",
        "name": chairman_name,
        "position": chairman_pos,
        "user_id": chairman_user.id if chairman_user else None,
        "signature_data_uri": signature_for(chairman_user),
        "is_finance_manager": False,
    })

    # 3. Deputy
    deputy_roles = ["deputy", "vice_ceo", "deputy_ceo", "ghaem_magham"]
    for cr_val, cr_lbl in role_fa_labels.items():
        if "قائم" in cr_lbl and cr_val not in deputy_roles:
            deputy_roles.append(cr_val)
    deputy_user = company_users_qs.filter(role__in=deputy_roles).first()
    if deputy_user:
        seen_user_ids.add(deputy_user.id)
        deputy_name = (deputy_user.get_full_name() or deputy_user.username).strip()
        deputy_pos = (deputy_user.department or "").strip() or "قائم‌مقام مدیرعامل"
        org_signatories.append({
            "key": "deputy",
            "title": "قائم‌مقام مدیرعامل",
            "name": deputy_name,
            "position": deputy_pos,
            "user_id": deputy_user.id,
            "signature_data_uri": signature_for(deputy_user),
            "is_finance_manager": False,
        })

    # Resolve finance manager to mark their signatory flag accurately
    fin_user, _, _, _ = resolve_finance_manager(getattr(letter, "company", None))
    fin_user_id = fin_user.id if fin_user else None
    is_debt_letter = is_debt_declaration_letter(letter)

    # 4. Other active staff & managers
    for u in company_users_qs.exclude(id__in=seen_user_ids).order_by("first_name", "last_name"):
        if u.role == "shareholder":
            continue
        dept = (u.department or "").strip()
        div_names = managed_div_by_user.get(u.id, [])
        team_names = managed_team_by_user.get(u.id, [])
        if dept:
            role_label = dept
        elif div_names:
            div_n = div_names[0]
            role_label = div_n if div_n.startswith("مدیر") else f"مدیر {div_n}"
        elif team_names:
            team_n = team_names[0]
            role_label = team_n if team_n.startswith("سرپرست") else f"سرپرست {team_n}"
        elif u.role == "finance" and getattr(u, "can_approve", False):
            role_label = "مدیر بخش مالی"
        else:
            role_label = role_fa_labels.get((u.role or "").lower().strip()) or u.get_role_display()

        is_fin_mgr = bool(fin_user_id and u.id == fin_user_id)
        effective_pos = "مدیر مالی و اداری" if (is_fin_mgr and is_debt_letter) else role_label
        full_n = (u.get_full_name() or u.username).strip()
        org_signatories.append({
            "key": f"user_{u.id}",
            "title": effective_pos,
            "name": full_n,
            "position": effective_pos,
            "user_id": u.id,
            "signature_data_uri": signature_for(u),
            "is_finance_manager": is_fin_mgr,
        })

    return ceo_name, org_signatories


def _format_body(body_text: str) -> str:
    cleaned = (body_text or "").strip()
    cleaned = re.sub(r"^به\s*:\s*", "", cleaned)
    return cleaned or "متن نامه در دسترس نیست."


def _font_stack(raw_font: str) -> str:
    f = (raw_font or "").strip()
    if "B Nazanin" in f:
        return "'B Nazanin', 'Vazirmatn', 'KKT Vazirmatn', Tahoma, sans-serif"
    if "B Titr" in f:
        return "'B Titr', 'B Nazanin', 'Vazirmatn', Tahoma, sans-serif"
    if "B Mitra" in f:
        return "'B Mitra', 'B Nazanin', 'Vazirmatn', Tahoma, sans-serif"
    return "'KKT Vazirmatn', 'Vazirmatn', 'B Nazanin', Tahoma, sans-serif"


_RESERVATION_STAMP_PATH = Path(__file__).resolve().parent / "assets" / "reservation_stamp.png"

HOTEL_SERVICES_ORDER: list[tuple[str, str]] = [
    ("accommodation", "اقامت"),
    ("breakfast", "صبحانه"),
    ("lunch", "ناهار"),
    ("dinner", "شام"),
    ("vip", "خدماتVIP"),
]

DEFAULT_HOTEL_REMARKS = (
    "احتراماً خواهشمند است اتاق‌های تمیز و مرتب و با نور کافی در نظر گرفته شود با تشکر"
)

CORPORATE_INVOICE_INFO = {
    "company_name": "خدمات مسافرت هوائی، گردشگری و زیارتی سفرهای کرمان خودرو",
    "national_id": "10102299450",
    "registration_number": "187914",
    "economic_code": "411155933751",
    "address": "تهران .خیابان قائم مقام .خیابان مطهری . پلاک 314.ساختمان ارگ جدید . طبقه 1 . واحد 101 . کد پستی : 1588635511",
    "sign_off": "با تشکر- مسئول رزرواسیون",
}


def get_reservation_stamp_data_uri() -> str:
    """Return base64 data URI for the blue reservation department stamp."""
    if not _RESERVATION_STAMP_PATH.exists():
        return ""
    raw = _RESERVATION_STAMP_PATH.read_bytes()
    return f"data:image/png;base64,{base64.b64encode(raw).decode('ascii')}"


def _room_cell_text(val: Any) -> str:
    try:
        num = int(val or 0)
    except (TypeError, ValueError):
        num = 0
    return to_persian_digits(num) if num > 0 else "---------"


def build_hotel_reservation_html(
    res_data: dict[str, Any],
    stamp_uri: str = "",
) -> str:
    """Render official RTL hotel reservation table, multi-passenger rows, service checkboxes & stamp."""
    hotel_name = str(res_data.get("hotel_name") or "").strip() or "نام هتل"
    checkin_greg = str(res_data.get("check_in_gregorian") or "").strip()
    checkout_greg = str(res_data.get("check_out_gregorian") or "").strip()
    checkin_jalali = str(res_data.get("check_in_jalali") or "").strip()
    checkout_jalali = str(res_data.get("check_out_jalali") or "").strip()
    try:
        nights = int(res_data.get("nights") or 0)
    except (TypeError, ValueError):
        nights = 0
    nights_fa = to_persian_digits(nights) if nights > 0 else "—"

    rooms = res_data.get("rooms") if isinstance(res_data.get("rooms"), dict) else {}
    single_txt = _room_cell_text(rooms.get("single"))
    double_txt = _room_cell_text(rooms.get("double"))
    suite_txt = _room_cell_text(rooms.get("suite"))

    raw_passengers = res_data.get("passengers") if isinstance(res_data.get("passengers"), list) else []
    passenger_lines: list[str] = []
    for idx, p in enumerate(raw_passengers, start=1):
        if not isinstance(p, dict):
            continue
        honorific = str(p.get("honorific") or "آقای").strip()
        name = str(p.get("name") or "").strip()
        nid = str(p.get("national_id") or "").strip()
        if not name and not nid:
            continue
        prefix = f"{to_persian_digits(idx)}. " if len(raw_passengers) > 1 else ""
        nid_part = f' <span style="color:#334155;">(کد ملی: <span dir="ltr">{html_lib.escape(nid)}</span>)</span>' if nid else ""
        passenger_lines.append(
            f'<div style="margin-bottom:0.8mm;">{prefix}{html_lib.escape(honorific)} <strong>{html_lib.escape(name or "—")}</strong>{nid_part}</div>'
        )
    passengers_html = "".join(passenger_lines) if passenger_lines else "<div>—</div>"

    services = res_data.get("services") if isinstance(res_data.get("services"), dict) else {}
    service_boxes: list[str] = []
    selected_labels: list[str] = []
    for key, label in HOTEL_SERVICES_ORDER:
        checked = bool(services.get(key))
        if checked:
            selected_labels.append(label)
        mark = "✓" if checked else "&nbsp;"
        box_bg = "#eff6ff" if checked else "#ffffff"
        box_border = "#1d4ed8" if checked else "#334155"
        service_boxes.append(
            f'<span style="display:inline-flex;align-items:center;gap:1.2mm;margin-left:3.5mm;white-space:nowrap;">'
            f'<span style="display:inline-block;width:3.4mm;height:3.4mm;border:1px solid {box_border};'
            f'background:{box_bg};color:#1e3a8a;text-align:center;line-height:3.2mm;font-size:8.5pt;font-weight:700;">{mark}</span>'
            f'<span>{html_lib.escape(label)}</span>'
            f"</span>"
        )

    remarks = str(res_data.get("remarks") or "").strip() or DEFAULT_HOTEL_REMARKS
    services_note = (
        f'<div style="margin-top:1mm;font-weight:700;color:#0f172a;">خدمات درخواستی به عهده شرکت: {" و ".join(selected_labels)}</div>'
        if selected_labels
        else ""
    )
    contact_phone = str(res_data.get("contact_phone") or "").strip() or "—"

    cell_css = "border:1px solid #334155;padding:1.6mm 2mm;vertical-align:middle;"
    hdr_css = "border:1px solid #334155;padding:1.6mm 1.5mm;background:#f1f5f9;font-weight:700;text-align:center;"

    stamp_block = (
        f'<div style="margin:2.5mm 0 2mm;display:flex;justify-content:flex-end;">'
        f'<img src="{stamp_uri}" alt="مهر واحد رزرواسیون" '
        f'style="width:48mm;max-height:22mm;object-fit:contain;" />'
        f"</div>"
        if stamp_uri
        else ""
    )

    return f"""
<div style="direction:rtl;font-size:10pt;line-height:1.7;color:#0f172a;">
  <div style="text-align:center;font-weight:800;font-size:13pt;margin-bottom:2mm;">درخواست  رزرو اتاق</div>
  <div style="font-weight:700;margin-bottom:1mm;">مدیریت محترم رزرواسیون {html_lib.escape(hotel_name)}</div>
  <div>با درود</div>
  <div style="margin-bottom:2.5mm;">احتراماً خواهشمند است دستور فرمائید در خصوص تایید درخواست رزرو اتاق درخواستی بشرح ذیل اقدام و نتیجه را کتباً ارسال نمایند.</div>

  <table dir="rtl" style="width:100%;border-collapse:collapse;font-size:8.8pt;line-height:1.5;margin-bottom:0;">
    <thead>
      <tr>
        <th rowspan="2" style="{hdr_css}width:15%;">تاریخ ورود</th>
        <th rowspan="2" style="{hdr_css}width:15%;">تاریخ خروج</th>
        <th rowspan="2" style="{hdr_css}width:11%;">مدت اقامت ( شب )</th>
        <th colspan="3" style="{hdr_css}width:21%;">تعداد اتاق مورد نیاز - باب</th>
        <th rowspan="2" style="{hdr_css}width:38%;">نام مسافر / مسافرین</th>
      </tr>
      <tr>
        <th style="{hdr_css}">یک تخت</th>
        <th style="{hdr_css}">دو تخته</th>
        <th style="{hdr_css}">سوئیت</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td dir="ltr" style="{cell_css}text-align:center;">{html_lib.escape(checkin_greg or "—")}</td>
        <td dir="ltr" style="{cell_css}text-align:center;">{html_lib.escape(checkout_greg or "—")}</td>
        <td rowspan="2" style="{cell_css}text-align:center;font-weight:700;font-size:10pt;">{html_lib.escape(nights_fa)}</td>
        <td rowspan="2" style="{cell_css}text-align:center;font-weight:600;">{html_lib.escape(single_txt)}</td>
        <td rowspan="2" style="{cell_css}text-align:center;font-weight:600;">{html_lib.escape(double_txt)}</td>
        <td rowspan="2" style="{cell_css}text-align:center;font-weight:600;">{html_lib.escape(suite_txt)}</td>
        <td rowspan="2" style="{cell_css}text-align:right;vertical-align:top;">{passengers_html}</td>
      </tr>
      <tr>
        <td style="{cell_css}text-align:center;">{html_lib.escape(to_persian_digits(checkin_jalali) if checkin_jalali else "—")}</td>
        <td style="{cell_css}text-align:center;">{html_lib.escape(to_persian_digits(checkout_jalali) if checkout_jalali else "—")}</td>
      </tr>
    </tbody>
  </table>

  <table dir="rtl" style="width:100%;border-collapse:collapse;font-size:9pt;line-height:1.6;margin-top:-1px;margin-bottom:2.5mm;">
    <tbody>
      <tr>
        <td colspan="2" style="{cell_css}background:#fafafa;">
          <span style="font-weight:700;margin-left:2.5mm;">هزینه خدمات</span>
          {"".join(service_boxes)}
          <span style="font-weight:600;">به عهده این شرکت می‌باشد.</span>
        </td>
      </tr>
      <tr>
        <td style="{cell_css}width:24mm;font-weight:700;text-align:center;background:#f8fafc;">توضیحات</td>
        <td style="{cell_css}">{html_lib.escape(remarks).replace(chr(10), "<br>")}{services_note}</td>
      </tr>
      <tr>
        <td style="{cell_css}width:24mm;font-weight:700;text-align:center;background:#f8fafc;">اطلاعات تماس</td>
        <td style="{cell_css}"><span dir="ltr" style="font-weight:700;">{html_lib.escape(contact_phone)}</span></td>
      </tr>
    </tbody>
  </table>

  {stamp_block}

  <div style="font-size:8.6pt;line-height:1.65;text-align:right;">
    <div>لازم به ذکر است اطلاعات شرکت جهت صدور فاکتور رسمی به شرح ذیل می‌باشد.</div>
    <div><strong>نام شرکت:</strong> {CORPORATE_INVOICE_INFO["company_name"]}</div>
    <div><strong>شناسه ملی :</strong> <span dir="ltr">{CORPORATE_INVOICE_INFO["national_id"]}</span></div>
    <div><strong>شماره ثبت:</strong> <span dir="ltr">{CORPORATE_INVOICE_INFO["registration_number"]}</span></div>
    <div><strong>کد اقتصادی:</strong> <span dir="ltr">{CORPORATE_INVOICE_INFO["economic_code"]}</span></div>
    <div><strong>آدرس:</strong> {CORPORATE_INVOICE_INFO["address"]}</div>
    <div style="font-weight:700;font-size:9.5pt;margin-top:2mm;text-align:left;">{CORPORATE_INVOICE_INFO["sign_off"]}</div>
  </div>
</div>
""".strip()


def build_letter_html(
    letter,
    overrides: dict[str, Any] | None = None,
    allowed_signature_user_ids: set[int] | None = None,
) -> str:
    """Build exact A4 portrait HTML matching the visual letterhead canvas."""
    overrides = overrides or {}
    company_settings = CompanySettings.load()
    base_cfg = normalize_letter_design(company_settings.letterhead_config)

    if isinstance(overrides.get("elements"), list) and overrides["elements"]:
        cfg = normalize_letter_design({**base_cfg, **overrides})
    else:
        cfg = normalize_letter_design({**base_cfg, **overrides})

    elements = cfg["elements"]
    font_stack = _font_stack(str(overrides.get("font_family") or cfg["font_family"]))
    line_height = float(overrides.get("line_height") or cfg["line_height"] or 2.1)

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

    letterhead_uri = str(overrides.get("letterhead_data_uri") or "") or _data_uri(company_settings.letterhead_path)
    use_bg = overrides.get("use_letterhead_bg")
    if use_bg is None:
        use_bg = bool(letterhead_uri)
    else:
        use_bg = bool(use_bg)

    logo_uri = _data_uri(company_settings.logo_path)
    stamp_uri = _data_uri(company_settings.stamp_path)
    # Client-supplied signature images are ignored: only a signature the user may
    # see on this letter (own or granted through a signature route) is printed.
    sig_uri = str(matched_sig.get("signature_data_uri") or "")
    ceo_signature_allowed = allowed_signature_user_ids is None or (
        matched_sig.get("user_id") is not None
        and matched_sig.get("user_id") in allowed_signature_user_ids
    )
    if not sig_uri and sig_key == "ceo" and ceo_signature_allowed:
        sig_uri = _data_uri(company_settings.signature_path)

    extra_data = overrides.get("extra_data")
    if not isinstance(extra_data, dict):
        extra_data = getattr(letter, "extra_data", None) or {}
    hotel_res = extra_data.get("hotel_reservation") if isinstance(extra_data, dict) else None
    has_hotel_res = isinstance(hotel_res, dict) and bool(hotel_res)
    res_stamp_uri = str(overrides.get("reservation_stamp_data_uri") or "") or get_reservation_stamp_data_uri()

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

    blocks_html = []
    for el in elements:
        if not el.get("show", True):
            continue
        etype = el["type"]
        # When printing WITH custom uploaded graphic or ON preprinted paper (use_bg=True with graphic, or show_default_header=False),
        # header_info / footer_info / bismillah still respect their own `show` flag.
        if use_bg and letterhead_uri and etype in ("header_info", "footer_info", "bismillah", "line"):
            # Background letterhead already contains graphics/logo/footer unless user explicitly positioned custom elements;
            # still skip corporate banner when uploaded letterhead image is active so it doesn't collide.
            if etype in ("header_info", "footer_info", "bismillah") and not el.get("force_on_bg"):
                continue

        x = float(el["x"])
        y = float(el["y"])
        w = float(el["w"])
        h = float(el["h"])
        fs = float(el.get("fontSize") or 12)
        bold = bool(el.get("bold"))
        align = str(el.get("align") or "right")
        color = str(el.get("color") or "#111827")
        el_lh = float(el.get("lineHeight") or line_height)

        base_style = (
            f"position:absolute;left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm;"
            f"direction:rtl;text-align:{align};color:{html_lib.escape(color)};"
            f"font-size:{fs}pt;font-weight:{'700' if bold else '400'};"
            f"line-height:{el_lh};box-sizing:border-box;"
        )

        if etype == "bismillah":
            blocks_html.append(f'<div style="{base_style}">« به نام خدا »</div>')
        elif etype == "header_info":
            logo_img = (
                f'<img src="{logo_uri}" alt="" style="height:15mm;width:auto;max-width:32mm;object-fit:contain;margin-left:3mm;" />'
                if logo_uri
                else ""
            )
            sub_meta = (
                f'<div style="font-size:8.5pt;color:#64748b;margin-top:0.5mm;">'
                f'شماره ثبت: {html_lib.escape(reg_no_fa)} · شناسه ملی: {html_lib.escape(nat_id_fa or "—")}'
                f"</div>"
                if reg_no_fa
                else ""
            )
            blocks_html.append(
                f'<div style="{base_style}display:flex;align-items:center;gap:3mm;">'
                f"{logo_img}"
                f'<div><div style="font-size:12pt;font-weight:800;color:#0f172a;">{html_lib.escape(company_name)}</div>'
                f'<div style="font-size:9pt;color:#475569;">سامانه یکپارچه اتوماسیون و مکاتبات اداری</div>'
                f"{sub_meta}</div></div>"
            )
        elif etype == "reg_number":
            blocks_html.append(
                f'<div style="{base_style}display:flex;justify-content:space-between;align-items:center;">'
                f'<span style="font-weight:700;">شماره:</span>'
                f'<span dir="ltr" style="font-weight:700;">{html_lib.escape(reg_num_fa)}</span>'
                f"</div>"
            )
        elif etype == "letter_date":
            blocks_html.append(
                f'<div style="{base_style}display:flex;justify-content:space-between;align-items:center;">'
                f'<span style="font-weight:700;">تاریخ:</span>'
                f'<span style="font-weight:700;">{html_lib.escape(letter_date_fa)}</span>'
                f"</div>"
            )
        elif etype == "attachments":
            blocks_html.append(
                f'<div style="{base_style}display:flex;justify-content:space-between;align-items:center;">'
                f'<span style="font-weight:700;">پیوست:</span>'
                f'<span>{html_lib.escape(att_text)}</span>'
                f"</div>"
            )
        elif etype == "line":
            thickness = float(el.get("thickness") or 1.5)
            blocks_html.append(
                f'<div style="position:absolute;left:{x}mm;top:{y}mm;width:{w}mm;height:{thickness}px;'
                f'background:{html_lib.escape(color)};"></div>'
            )
        elif etype == "rect":
            border_c = html_lib.escape(str(el.get("color") or "#cbd5e1"))
            bg_c = html_lib.escape(str(el.get("bg") or "transparent"))
            blocks_html.append(
                f'<div style="position:absolute;left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm;'
                f'border:1px solid {border_c};background:{bg_c};box-sizing:border-box;"></div>'
            )
        elif etype == "subject":
            blocks_html.append(
                f'<div style="{base_style}border-bottom:1px solid #cbd5e1;padding-bottom:1.5mm;">'
                f"{html_lib.escape(letter.subject or '')}</div>"
            )
        elif etype == "body":
            if has_hotel_res:
                hotel_html = build_hotel_reservation_html(hotel_res, res_stamp_uri)
                body_style = (
                    f"position:absolute;left:{x}mm;top:{y}mm;width:{w}mm;min-height:{h}mm;"
                    f"direction:rtl;text-align:right;color:{html_lib.escape(color)};box-sizing:border-box;"
                )
                blocks_html.append(f'<div style="{body_style}">{hotel_html}</div>')
            else:
                body_txt = html_lib.escape(_format_body(letter.body)).replace("\n", "<br>")
                blocks_html.append(
                    f'<div style="{base_style}text-indent:0;overflow:hidden;">{body_txt}</div>'
                )
        elif etype == "signatory":
            if has_hotel_res and not overrides.get("show_signatory_with_hotel"):
                continue
            raw_sig_text = el.get("text")
            if raw_sig_text is None or str(raw_sig_text).strip() == "":
                raw_sig_text = "با احترام و آرزوی توفیق\n{company_name}\n{signatory_name}\n{signatory_position}"
            sig_txt = str(raw_sig_text)
            for k, v in placeholders.items():
                sig_txt = sig_txt.replace(f"{{{k}}}", v)
            lines_html = "".join(
                f'<div>{html_lib.escape(line.strip())}</div>'
                for line in sig_txt.splitlines()
                if line.strip()
            )
            blocks_html.append(
                f'<div style="{base_style}display:flex;flex-direction:column;justify-content:flex-start;overflow:hidden;">'
                f"{lines_html}</div>"
            )
        elif etype == "stamp_signature":
            if has_hotel_res and not overrides.get("show_signatory_with_hotel"):
                continue
            mode = str(el.get("text") or "both").strip().lower()
            show_sig = mode in ("both", "signature")
            show_stp = mode in ("both", "stamp")
            sig_img = (
                f'<img src="{sig_uri}" alt="" style="max-height:92%;max-width:48%;object-fit:contain;" />'
                if (show_sig and sig_uri)
                else ""
            )
            stamp_img = (
                f'<img src="{stamp_uri}" alt="" style="max-height:96%;max-width:48%;object-fit:contain;opacity:0.88;mix-blend-mode:multiply;" />'
                if (show_stp and stamp_uri)
                else ""
            )
            blocks_html.append(
                f'<div style="position:absolute;left:{x}mm;top:{y}mm;width:{w}mm;height:{h}mm;'
                f'display:flex;align-items:center;justify-content:center;gap:2mm;box-sizing:border-box;">'
                f"{sig_img}{stamp_img}</div>"
            )
        elif etype == "footer_info":
            parts = [p for p in [addr_str, f"کد پستی: {postal_fa}" if postal_fa else "", f"تلفن: {phone_fa}" if phone_fa else ""] if p]
            footer_txt = " · ".join(parts)
            blocks_html.append(
                f'<div style="{base_style}border-top:1px solid #cbd5e1;padding-top:1.5mm;">'
                f"{html_lib.escape(footer_txt)}</div>"
            )
        elif etype == "text":
            txt = str(el.get("text") or "")
            for k, v in placeholders.items():
                txt = txt.replace(f"{{{k}}}", v)
            blocks_html.append(
                f'<div style="{base_style}overflow:hidden;">{html_lib.escape(txt).replace(chr(10), "<br>")}</div>'
            )

    bg_style = ""
    if use_bg and letterhead_uri:
        bg_style = (
            f"background-image:url('{letterhead_uri}');"
            "background-size:100% 100%;background-position:center;background-repeat:no-repeat;"
        )

    font_faces = _embedded_font_faces()
    return f"""<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<style>
{font_faces}
@page {{
  size: 210mm 297mm;
  margin: 0;
}}
* {{
  box-sizing: border-box;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}}
html, body {{
  margin: 0;
  padding: 0;
  width: 210mm;
  height: 297mm;
  font-family: {font_stack};
  background: #ffffff;
}}
.page {{
  position: relative;
  width: 210mm;
  height: 297mm;
  overflow: hidden;
  {bg_style}
}}
</style>
</head>
<body>
  <div class="page">
    {''.join(blocks_html)}
  </div>
</body>
</html>"""


def render_letter_pdf_bytes(
    letter,
    overrides: dict[str, Any] | None = None,
    allowed_signature_user_ids: set[int] | None = None,
) -> bytes:
    """Render an official letter on letterhead as A4 PDF bytes."""
    html = build_letter_html(
        letter, overrides=overrides,
        allowed_signature_user_ids=allowed_signature_user_ids,
    )
    return html_to_pdf(html)
