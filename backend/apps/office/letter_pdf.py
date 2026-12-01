"""
Official Correspondence Letterhead Designer defaults & HTML-to-PDF renderer.

Uses the exact same millimeter-based A4 coordinate system (210 x 297 mm) as the
visual Drag-and-Drop editor on the frontend so exported PDFs and instant prints
match the canvas placement accurately.
"""

from __future__ import annotations

import copy
import html as html_lib
import re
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
            "label": "امضا و مهر صاحب امضا",
            "x": side,
            "y": 218,
            "w": 72,
            "h": 50,
            "show": True,
            "fontSize": 11,
            "bold": True,
            "align": "center",
            "color": "#111827",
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


def resolve_org_signatories(letter, company_settings: CompanySettings) -> tuple[str, list[dict[str, Any]]]:
    """Build dynamic signatories list from organizational Users, CustomRoles, Divisions & Teams."""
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
    org_signatories.append({
        "key": "ceo",
        "title": "مدیرعامل",
        "name": ceo_name or "مدیرعامل",
        "position": ceo_pos if "مدیرعامل" in ceo_pos else f"مدیرعامل ({ceo_pos})",
        "user_id": ceo_user.id if ceo_user else None,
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
        })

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

        full_n = (u.get_full_name() or u.username).strip()
        org_signatories.append({
            "key": f"user_{u.id}",
            "title": role_label,
            "name": full_n,
            "position": role_label,
            "user_id": u.id,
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


def build_letter_html(letter, overrides: dict[str, Any] | None = None) -> str:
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

    _, org_signatories = resolve_org_signatories(letter, company_settings)
    sig_key = str(overrides.get("signatory_key") or "ceo")
    matched_sig = next((s for s in org_signatories if s["key"] == sig_key), org_signatories[0])
    sig_name = str(overrides.get("signatory_name") or matched_sig["name"])
    sig_pos = str(overrides.get("signatory_position") or matched_sig["position"])

    letterhead_uri = str(overrides.get("letterhead_data_uri") or "") or _data_uri(company_settings.letterhead_path)
    use_bg = overrides.get("use_letterhead_bg")
    if use_bg is None:
        use_bg = bool(letterhead_uri)
    else:
        use_bg = bool(use_bg)

    logo_uri = _data_uri(company_settings.logo_path)
    stamp_uri = _data_uri(company_settings.stamp_path)
    sig_uri = str(overrides.get("signature_data_uri") or "")
    if not sig_uri and sig_key == "ceo":
        sig_uri = _data_uri(company_settings.signature_path)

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
            body_txt = html_lib.escape(_format_body(letter.body)).replace("\n", "<br>")
            blocks_html.append(
                f'<div style="{base_style}text-indent:10mm;overflow:hidden;">{body_txt}</div>'
            )
        elif etype == "signatory":
            sig_img = (
                f'<img src="{sig_uri}" alt="" style="max-height:18mm;max-width:38mm;object-fit:contain;" />'
                if sig_uri
                else ""
            )
            stamp_img = (
                f'<img src="{stamp_uri}" alt="" style="position:absolute;right:-4mm;max-height:20mm;max-width:26mm;object-fit:contain;opacity:0.85;mix-blend-mode:multiply;" />'
                if stamp_uri
                else ""
            )
            blocks_html.append(
                f'<div style="{base_style}display:flex;flex-direction:column;align-items:center;">'
                f'<div style="font-weight:700;">با احترام و آرزوی توفیق</div>'
                f'<div style="font-weight:800;font-size:{fs + 0.5}pt;margin-top:1mm;">{html_lib.escape(company_name)}</div>'
                f'<div style="font-weight:700;margin-top:1mm;">{html_lib.escape(sig_name)}</div>'
                f'<div style="font-weight:600;color:#334155;font-size:{max(9.0, fs - 1)}pt;">{html_lib.escape(sig_pos)}</div>'
                f'<div style="position:relative;margin-top:2mm;width:44mm;height:20mm;display:flex;align-items:center;justify-content:center;">'
                f"{sig_img}{stamp_img}"
                f"</div></div>"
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


def render_letter_pdf_bytes(letter, overrides: dict[str, Any] | None = None) -> bytes:
    """Render an official letter on letterhead as A4 PDF bytes."""
    html = build_letter_html(letter, overrides=overrides)
    return html_to_pdf(html)
