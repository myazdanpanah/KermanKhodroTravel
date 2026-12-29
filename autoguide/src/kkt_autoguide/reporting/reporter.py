"""Run Reporter: human-readable run report (HTML + Markdown)."""

from __future__ import annotations

import html
from pathlib import Path
from typing import Any

from ..config import Config
from ..util import read_json, resolve_run_dir


def build_run_report(cfg: Config, run_ref: str | None = "latest") -> dict[str, Any]:
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    run_meta = read_json(run_dir / "run.json")
    quality = None
    qp = run_dir / "quality" / "report.json"
    if qp.is_file():
        quality = read_json(qp)

    rows = []
    for sc in run_meta.get("scenarios", []):
        rows.append(
            f"<tr><td>{html.escape(sc['id'])}</td><td>{html.escape(sc['title'])}</td><td>{html.escape(sc['module'])}</td>"
            f"<td>{html.escape(cfg.role_label(sc['role']))}</td><td>{sc['steps_passed']}/{sc['steps_total']}</td>"
            f"<td>{html.escape(sc['status'])}</td><td>{sc.get('duration_seconds', '-')}</td></tr>"
        )
    failed = ""
    if quality and quality.get("failed_checks"):
        failed = "<h2>بررسی‌های ناموفق کنترل کیفیت</h2><ul>" + "".join(
            f"<li>[{html.escape(c['scope'])}] {html.escape(c['check'])} — {html.escape(str(c['detail']))}</li>"
            for c in quality["failed_checks"]
        ) + "</ul>"
    artifacts = {
        "pdf": [str(p) for p in sorted(cfg.pdf_dir.glob("*.pdf"))],
        "site": str(cfg.html_dir / "index.html"),
        "videos": [str(p) for p in sorted(cfg.video_dir.glob("*/*.mp4"))],
    }
    doc = f"""<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"/>
<title>گزارش اجرا {html.escape(run_dir.name)}</title>
<style>body{{font-family:Tahoma,sans-serif;direction:rtl;margin:30px;color:#14223a}}table{{border-collapse:collapse;width:100%}}
th,td{{border:1px solid #cfd8e6;padding:8px;text-align:right}}th{{background:#eef3fb}}code{{background:#f3f6fb;padding:2px 6px;border-radius:4px}}</style></head>
<body><h1>گزارش اجرای AutoGuide — {html.escape(run_dir.name)}</h1>
<p>وضعیت اجرا: <strong>{html.escape(run_meta.get('status', ''))}</strong> | شروع: {html.escape(str(run_meta.get('started_at', '')))} | پایان: {html.escape(str(run_meta.get('finished_at', '')))}</p>
<p>شرکت آزمایشی: {html.escape(str(run_meta.get('fixture_company', '')))} | Commit: <code>{html.escape(str(run_meta.get('git', '')))}</code></p>
<h2>سناریوها</h2><table><thead><tr><th>شناسه</th><th>عنوان</th><th>ماژول</th><th>نقش</th><th>مراحل</th><th>وضعیت</th><th>مدت (ثانیه)</th></tr></thead>
<tbody>{''.join(rows)}</tbody></table>
{failed}
<h2>خروجی‌ها</h2><ul>
<li>PDF: {''.join(f'<div>{html.escape(p)}</div>' for p in artifacts['pdf']) or '-'}</li>
<li>سایت راهنما: {html.escape(artifacts['site'])}</li>
<li>ویدئوها: {''.join(f'<div>{html.escape(p)}</div>' for p in artifacts['videos']) or '-'}</li>
</ul></body></html>"""
    cfg.reports_dir.mkdir(parents=True, exist_ok=True)
    html_path = cfg.reports_dir / f"run-{run_dir.name}.html"
    html_path.write_text(doc, encoding="utf-8")
    md = [f"# گزارش اجرای AutoGuide — {run_dir.name}", "", f"- وضعیت: **{run_meta.get('status')}**"]
    for sc in run_meta.get("scenarios", []):
        md.append(f"- `{sc['id']}` ({sc['role']}): {sc['steps_passed']}/{sc['steps_total']} — {sc['status']}")
    if quality:
        md.append(f"- کنترل کیفیت: **{quality['overall_status']}** ({quality['checks_passed']}/{quality['checks_total']}), انتشار: **{quality['publish_status']}**")
    md_path = cfg.reports_dir / f"run-{run_dir.name}.md"
    md_path.write_text("\n".join(md) + "\n", encoding="utf-8")
    return {"run_id": run_dir.name, "html": str(html_path), "markdown": str(md_path), "artifacts": artifacts, "quality": quality}
