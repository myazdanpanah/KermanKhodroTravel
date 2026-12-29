"""PDF publisher: RTL HTML + Chromium (Edge) print, searchable text, embedded Vazirmatn."""

from __future__ import annotations

import html
from datetime import datetime
from pathlib import Path
from typing import Any

from ..config import Config
from ..scenarios import find_scenario
from ..util import fa_num, read_json, resolve_run_dir, write_json


def _collect_guides(cfg: Config, run_dir: Path) -> list[dict[str, Any]]:
    run_meta = read_json(run_dir / "run.json")
    guides: list[dict[str, Any]] = []
    for sc in run_meta.get("scenarios", []):
        scenario_dir = run_dir / "scenarios" / sc["id"]
        guide_path = scenario_dir / "content" / "guide.json"
        facts_path = scenario_dir / "facts.json"
        if not guide_path.is_file() or not facts_path.is_file():
            continue
        facts = read_json(facts_path)
        if facts.get("status") != "passed":
            continue
        guide = read_json(guide_path)
        scenario = find_scenario(cfg, sc["id"])
        videos = []
        for version in ("narrated", "subtitle-only"):
            vp = cfg.video_dir / sc["id"] / f"{version}.mp4"
            if vp.is_file():
                videos.append({"version": version, "path": str(vp)})
        guides.append(
            {
                "scenario": scenario,
                "facts": facts,
                "guide": guide,
                "scenario_dir": scenario_dir,
                "videos": videos,
            }
        )
    return guides


def _guide_html(cfg: Config, item: dict[str, Any], base: Path, heading_level: str = "h2") -> str:
    scenario = item["scenario"]
    facts = item["facts"]
    role_labels = "، ".join(cfg.role_label(r) for r in scenario.audience.roles)
    parts: list[str] = []
    parts.append(f"<section class='guide' id='{html.escape(scenario.id)}'>")
    parts.append(f"<{heading_level}>{html.escape(scenario.title)}</{heading_level}>")
    parts.append(
        f"<p class='meta'><span>ماژول: {html.escape(scenario.module)}</span>"
        f"<span>نقش‌های مجاز: {html.escape(role_labels)}</span></p>"
    )
    if scenario.goal:
        parts.append(f"<p><strong>هدف:</strong> {html.escape(scenario.goal)}</p>")
    if scenario.description:
        parts.append(f"<p>{html.escape(scenario.description)}</p>")
    if scenario.preconditions:
        parts.append("<h4>پیش‌نیازها</h4><ul>" + "".join(f"<li>{html.escape(p)}</li>" for p in scenario.preconditions) + "</ul>")
    parts.append("<h4>مراحل</h4>")
    parts.append("<ol class='steps'>")
    for step in facts["steps"]:
        narr = html.escape((step.get("narration") or "").strip())
        img_rel = step.get("screenshot_annotated")
        img_html = ""
        if img_rel:
            img_path = item["scenario_dir"] / img_rel
            img_html = f"<figure><img src='{img_path.as_uri()}' alt='مرحله {fa_num(step['index'])}'/></figure>"
        ui = (
            f"<div class='ui-note'>متن واقعی رابط کاربری: «{html.escape(step['ui_text'])}»</div>"
            if step.get("ui_text")
            else ""
        )
        parts.append(
            f"<li><div class='step-head'><span class='step-badge'>{fa_num(step['index'])}</span>"
            f"<span>{narr}</span></div>{ui}{img_html}</li>"
        )
    parts.append("</ol>")
    parts.append("<h4>نتیجه مورد انتظار</h4>")
    parts.append(f"<p>{html.escape(scenario.expected_result or 'مراحل بدون خطا انجام می‌شوند و نتیجه در صفحه نمایش داده می‌شود.')}</p>")
    errors = scenario.common_errors or [
        {"problem": "پیام خطا هنگام اجرای مرحله", "solution": "اطلاعات واردشده را بررسی کنید و مرحله را دوباره تکرار کنید."}
    ]
    parts.append("<h4>خطاهای رایج و روش رفع آن‌ها</h4><ul>")
    for err in errors:
        parts.append(f"<li><strong>{html.escape(err.get('problem', ''))}:</strong> {html.escape(err.get('solution', ''))}</li>")
    parts.append("</ul>")
    parts.append("<h4>نکته امنیتی و محدودیت دسترسی</h4>")
    parts.append(
        f"<p>{html.escape(scenario.security_note or 'این راهنما فقط برای نقش‌های مجاز است. دسترسی واقعی کاربر در سامانه ملاک است.')}</p>"
    )
    parts.append("</section>")
    return "\n".join(parts)


def _document_html(cfg: Config, guides: list[dict[str, Any]], title: str, subtitle: str) -> str:
    branding = cfg.branding
    font_regular = cfg.path(branding["font_regular"]).as_uri()
    font_medium = cfg.path(branding["font_medium"]).as_uri()
    font_bold = cfg.path(branding["font_bold"]).as_uri()
    logo_path = cfg.path(branding["logo_path"])
    logo = f"<img class='logo' src='{logo_path.as_uri()}' alt='لوگو'/>" if logo_path.is_file() else ""
    generated = datetime.now().strftime("%Y-%m-%d")
    guides_cfg = cfg.output["guides"]
    toc = "".join(
        f"<li><a href='#{html.escape(g['scenario'].id)}'>{html.escape(g['scenario'].title)}</a></li>" for g in guides
    )
    body = "\n".join(_guide_html(cfg, g, cfg.home) for g in guides)
    return f"""<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8"/>
<title>{html.escape(title)}</title>
<style>
@font-face {{ font-family: 'Vazirmatn'; src: url('{font_regular}') format('truetype'); font-weight: 400; }}
@font-face {{ font-family: 'Vazirmatn'; src: url('{font_medium}') format('truetype'); font-weight: 500; }}
@font-face {{ font-family: 'Vazirmatn'; src: url('{font_bold}') format('truetype'); font-weight: 700; }}
@page {{ size: A4; margin: 16mm 14mm 18mm 14mm; }}
* {{ box-sizing: border-box; }}
body {{ font-family: 'Vazirmatn', sans-serif; direction: rtl; color: #14223a; font-size: 11.5pt; line-height: 1.9; margin: 0; }}
.cover {{ height: 250mm; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
  background: linear-gradient(180deg, #0B2A4A 0%, #143b66 100%); color: #fff; border-radius: 18px; page-break-after: always; padding: 20mm; }}
.cover .logo {{ height: 30mm; margin-bottom: 10mm; }}
.cover h1 {{ font-size: 26pt; margin: 0 0 6mm; font-weight: 700; }}
.cover p {{ font-size: 13pt; margin: 2mm 0; color: #e7eefc; }}
.cover .org {{ font-size: 15pt; font-weight: 700; margin-bottom: 4mm; }}
.toc {{ page-break-after: always; }}
.toc h2, .guide h2 {{ color: #0B2A4A; border-bottom: 3px solid #3678F6; padding-bottom: 6px; }}
.toc ol li {{ margin: 3mm 0; font-size: 13pt; }}
a {{ color: #1d5bd8; text-decoration: none; }}
.guide {{ page-break-before: always; }}
.meta {{ display: flex; gap: 8mm; color: #4c5b73; font-size: 10pt; border-right: 4px solid #24C6B2; padding-right: 4mm; }}
h4 {{ color: #0B2A4A; margin: 6mm 0 2mm; font-size: 12.5pt; }}
ol.steps {{ padding: 0; list-style: none; margin: 0; }}
ol.steps > li {{ margin: 0 0 7mm; page-break-inside: avoid; }}
.step-head {{ display: flex; align-items: flex-start; gap: 4mm; font-weight: 500; }}
.step-badge {{ display: inline-flex; min-width: 8mm; height: 8mm; align-items: center; justify-content: center; border-radius: 50%;
  background: #E5484D; color: #fff; font-weight: 700; font-size: 11pt; flex: 0 0 auto; }}
figure {{ margin: 3mm 0 0; text-align: center; }}
figure img {{ max-width: 100%; max-height: 118mm; border: 1px solid #cfd8e6; border-radius: 8px; }}
.ui-note {{ font-size: 9.5pt; color: #4c5b73; margin-top: 1.5mm; }}
</style>
</head>
<body>
<div class="cover">
{logo}
<div class="org">{html.escape(guides_cfg['organization'])}</div>
<h1>{html.escape(title)}</h1>
<p>{html.escape(subtitle)}</p>
<p>تاریخ تولید: {generated} | نسخه سامانه: {html.escape(str(guides_cfg['system_version']))} | نسخه راهنما: {html.escape(str(guides_cfg['guide_version']))}</p>
</div>
<div class="toc"><h2>فهرست مطالب</h2><ol>{toc}</ol></div>
{body}
</body>
</html>"""


def _print_pdf(cfg: Config, html_doc: str, html_path: Path, pdf_path: Path) -> None:
    from playwright.sync_api import sync_playwright

    html_path.parent.mkdir(parents=True, exist_ok=True)
    html_path.write_text(html_doc, encoding="utf-8")
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        kwargs: dict[str, Any] = {"headless": True}
        channel = cfg.capture["browser"].get("channel")
        if channel:
            kwargs["channel"] = channel
        browser = p.chromium.launch(**kwargs)
        page = browser.new_page()
        page.goto(html_path.as_uri(), wait_until="load")
        page.emulate_media(media="print")
        page.wait_for_timeout(400)
        page.pdf(
            path=str(pdf_path),
            format=cfg.output["guides"].get("pdf_page_size", "A4"),
            print_background=True,
            display_header_footer=True,
            header_template="<div></div>",
            footer_template=(
                "<div style='width:100%;font-family:sans-serif;font-size:9px;color:#4c5b73;text-align:center;direction:rtl;'>"
                "<span class='pageNumber'></span> از <span class='totalPages'></span></div>"
            ),
        )
        browser.close()


def build_pdf(cfg: Config, run_ref: str | None = "latest", log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    guides = _collect_guides(cfg, run_dir)
    if not guides:
        raise RuntimeError("No passed scenarios with content found; nothing to publish as PDF")
    guides_cfg = cfg.output["guides"]
    work = run_dir / "publish" / "pdf"
    results: dict[str, Any] = {"run_id": run_dir.name, "pdfs": []}

    full_title = guides_cfg["product_title"]
    full_html = _document_html(cfg, guides, full_title, "راهنمای جامع ماژول‌ها و نقش‌ها")
    full_pdf = cfg.pdf_dir / "kkt-autoguide-full.pdf"
    _print_pdf(cfg, full_html, work / "full.html", full_pdf)
    results["pdfs"].append({"id": "full", "title": full_title, "path": str(full_pdf), "guides": [g["scenario"].id for g in guides]})

    modules = sorted({g["scenario"].module for g in guides})
    for module in modules:
        items = [g for g in guides if g["scenario"].module == module]
        title = f"راهنمای ماژول {module}"
        doc = _document_html(cfg, items, title, f"راهنمای مستقل ماژول {module}")
        out = cfg.pdf_dir / f"kkt-autoguide-{module}.pdf"
        _print_pdf(cfg, doc, work / f"{module}.html", out)
        results["pdfs"].append({"id": module, "title": title, "path": str(out), "guides": [g["scenario"].id for g in items]})
        log(f"PDF built: {out.name}")

    write_json(run_dir / "publish" / "pdf.json", results)
    return results
