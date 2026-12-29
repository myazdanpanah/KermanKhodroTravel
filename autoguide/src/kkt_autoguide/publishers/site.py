"""Online guide site publisher (MkDocs Material, static, Persian RTL, searchable)."""

from __future__ import annotations

import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

import yaml

from ..config import Config
from ..scenarios import find_scenario
from ..util import read_json, resolve_run_dir, write_json


STYLES_CSS = """
@font-face { font-family: 'Vazirmatn'; src: url('fonts/Vazirmatn-Regular.ttf') format('truetype'); font-weight: 400; }
@font-face { font-family: 'Vazirmatn'; src: url('fonts/Vazirmatn-Medium.ttf') format('truetype'); font-weight: 500; }
@font-face { font-family: 'Vazirmatn'; src: url('fonts/Vazirmatn-Bold.ttf') format('truetype'); font-weight: 700; }
:root { --md-text-font-family: 'Vazirmatn', sans-serif; --md-code-font-family: 'Vazirmatn', monospace; }
body, .md-typeset, input, button { font-family: 'Vazirmatn', sans-serif; }
.md-typeset img { border: 1px solid var(--md-default-fg-color--lightest); border-radius: 8px; max-width: 100%; }
.md-typeset video { width: 100%; border-radius: 8px; margin: 1rem 0; }
.guide-card { border: 1px solid #d7e0ee; border-radius: 12px; padding: 0.9rem 1.1rem; margin: 0.7rem 0; }
.guide-card h3 { margin: 0 0 0.3rem; }
.tag { display: inline-block; font-size: 0.75rem; padding: 2px 10px; border-radius: 999px; background: #e8f0ff; color: #1d5bd8; margin-inline-end: 6px; }
"""


def _load_guides(cfg: Config, run_dir: Path) -> list[dict[str, Any]]:
    run_meta = read_json(run_dir / "run.json")
    out: list[dict[str, Any]] = []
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
        out.append({"scenario": find_scenario(cfg, sc["id"]), "guide": guide, "facts": facts, "scenario_dir": scenario_dir})
    return out


def _front_matter(title: str, description: str = "") -> str:
    return f"---\ntitle: {title}\ndescription: {description}\n---\n\n"


def build_site(cfg: Config, run_ref: str | None = "latest", log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    guides = _load_guides(cfg, run_dir)
    if not guides:
        raise RuntimeError("No passed scenarios with content found; nothing to publish as site")
    guides_cfg = cfg.output["guides"]
    generated = datetime.now().strftime("%Y-%m-%d")
    site_src = run_dir / "publish" / "site_src"
    docs = site_src / "docs"
    if site_src.exists():
        shutil.rmtree(site_src)
    (docs / "assets" / "fonts").mkdir(parents=True, exist_ok=True)
    for font_key in ("font_regular", "font_medium", "font_bold"):
        src = cfg.path(cfg.branding[font_key])
        if src.is_file():
            shutil.copy2(src, docs / "assets" / "fonts" / src.name)
    (docs / "assets" / "styles.css").write_text(STYLES_CSS, encoding="utf-8")

    by_module: dict[str, list[dict[str, Any]]] = {}
    by_role: dict[str, list[dict[str, Any]]] = {}
    nav_guides: list[Any] = []

    for item in guides:
        scenario = item["scenario"]
        scenario_dir = item["scenario_dir"]
        sid = scenario.id
        module = scenario.module
        target_dir = docs / "guides" / sid
        (target_dir / "images").mkdir(parents=True, exist_ok=True)
        # Copy annotated images
        images = item["guide"].get("images", {})
        for _idx, rel in images.items():
            src = item["scenario_dir"] / "content" / rel
            if src.is_file():
                shutil.copy2(src, target_dir / "images" / src.name)
        # Copy videos if built
        videos_html = ""
        for version, label in (("narrated", "نسخه با گوینده فارسی"), ("subtitle-only", "نسخه بدون گوینده (با زیرنویس)")):
            vp = cfg.video_dir / sid / f"{version}.mp4"
            if vp.is_file():
                (target_dir / "videos").mkdir(parents=True, exist_ok=True)
                shutil.copy2(vp, target_dir / "videos" / f"{version}.mp4")
                videos_html += (
                    f"\n## ویدئوی آموزشی — {label}\n\n"
                    f"<video controls preload='metadata'><source src='videos/{version}.mp4' type='video/mp4'/></video>\n\n"
                    f"[دانلود زیرنویس SRT](videos/guide.srt)\n"
                )
        for sub in ("guide.srt", "guide.vtt"):
            sp = scenario_dir / "subtitles" / sub
            if sp.is_file():
                (target_dir / "videos").mkdir(parents=True, exist_ok=True)
                shutil.copy2(sp, target_dir / "videos" / sub)

        md = (item["scenario_dir"] / "content" / "guide.md").read_text(encoding="utf-8")
        # Strip the H1 (Material shows page title) and append video section.
        lines = md.splitlines()
        if lines and lines[0].startswith("# "):
            lines = lines[1:]
        md_body = _front_matter(scenario.title, scenario.goal or scenario.title) + "\n".join(lines).strip() + "\n" + videos_html
        (target_dir / "index.md").write_text(md_body, encoding="utf-8")

        by_module.setdefault(module, []).append(item)
        for role in scenario.audience.roles:
            by_role.setdefault(role, []).append(item)
        nav_guides.append((f"{module}/{scenario.title}", f"guides/{sid}/index.md"))

    # Module pages
    for module, items in sorted(by_module.items()):
        body = _front_matter(f"ماژول {module}") + f"# راهنمای ماژول {module}\n\n"
        for item in items:
            s = item["scenario"]
            roles = "، ".join(cfg.role_label(r) for r in s.audience.roles)
            body += (
                f"<div class='guide-card'><h3><a href='../guides/{s.id}/'>{s.title}</a></h3>"
                f"<p>{s.goal or ''}</p><p><span class='tag'>ماژول: {s.module}</span><span class='tag'>نقش‌ها: {roles}</span></p></div>\n\n"
            )
        (docs / "modules").mkdir(exist_ok=True)
        (docs / "modules" / f"{module}.md").write_text(body, encoding="utf-8")

    # Role pages
    for role, items in sorted(by_role.items()):
        label = cfg.role_label(role)
        body = _front_matter(f"راهنمای {label}") + f"# راهنمای کاربران با نقش {label}\n\n"
        body += "راهنماهای زیر بر اساس نقش و دسترسی واقعی این کاربر گروه‌بندی شده‌اند.\n\n"
        for item in items:
            s = item["scenario"]
            body += (
                f"<div class='guide-card'><h3><a href='../guides/{s.id}/'>{s.title}</a></h3>"
                f"<p>{s.goal or ''}</p><p><span class='tag'>ماژول: {s.module}</span></p></div>\n\n"
            )
        (docs / "roles").mkdir(exist_ok=True)
        (docs / "roles" / f"{role}.md").write_text(body, encoding="utf-8")

    # Index
    index = _front_matter("راهنمای کاربری Kerman Khodro Travel") + (
        f"# {guides_cfg['product_title']}\n\n"
        "این راهنما به‌صورت خودکار از اجرای واقعی سامانه در محیط آزمایشی تولید شده است. "
        "تصاویر، متن مراحل و ویدئوها با رفتار واقعی رابط کاربری تطابق دارند.\n\n"
        f"تاریخ تولید: {generated} | نسخه سامانه: {guides_cfg['system_version']}\n\n"
        "## جست‌وجو و فیلتر\n\n"
        "از کادر جست‌وجوی بالای صفحه برای یافتن سریع استفاده کنید، یا از صفحه‌های «بر اساس نقش» و «بر اساس ماژول» فیلتر کنید.\n\n"
        "## راهنماها\n\n"
    )
    for item in guides:
        s = item["scenario"]
        roles = "، ".join(cfg.role_label(r) for r in s.audience.roles)
        index += (
            f"<div class='guide-card'><h3><a href='guides/{s.id}/'>{s.title}</a></h3>"
            f"<p>{s.goal or ''}</p><p><span class='tag'>ماژول: {s.module}</span><span class='tag'>نقش‌ها: {roles}</span></p></div>\n\n"
        )
    index += "\n## نقش‌ها\n\n" + " | ".join(f"[{cfg.role_label(r)}](roles/{r}.md)" for r in sorted(by_role)) + "\n\n"
    index += "## ماژول‌ها\n\n" + " | ".join(f"[{m}](modules/{m}.md)" for m in sorted(by_module)) + "\n"
    (docs / "index.md").write_text(index, encoding="utf-8")

    nav: list[Any] = [{"خانه": "index.md"}]
    nav.append({"ماژول‌ها": [{m: f"modules/{m}.md"} for m in sorted(by_module)]})
    nav.append({"نقش‌ها": [{cfg.role_label(r): f"roles/{r}.md"} for r in sorted(by_role)]})
    nav.append({"راهنماها": [{title: path} for title, path in nav_guides]})

    mkdocs_yml = {
        "site_name": guides_cfg["product_title"],
        "site_description": "راهنمای کاربری فارسی و تصویری سامانه Kerman Khodro Travel",
        "docs_dir": "docs",
        "site_dir": str(cfg.html_dir),
        "use_directory_urls": True,
        "theme": {
            "name": "material",
            "language": "fa",
            "direction": "rtl",
            "font": False,
            "features": ["navigation.top", "search.highlight", "content.code.copy"],
            "palette": [
                {"media": "(prefers-color-scheme: light)", "scheme": "default", "primary": "indigo", "accent": "cyan"},
                {"media": "(prefers-color-scheme: dark)", "scheme": "slate", "primary": "indigo", "accent": "cyan"},
            ],
        },
        "extra_css": ["assets/styles.css"],
        "plugins": ["search"],
        "markdown_extensions": ["tables", "admonition", "attr_list", "toc"],
        "nav": nav,
    }
    (site_src / "mkdocs.yml").write_text(yaml.safe_dump(mkdocs_yml, allow_unicode=True, sort_keys=False), encoding="utf-8")

    cmd = [sys.executable, "-m", "mkdocs", "build", "--clean", "-f", str(site_src / "mkdocs.yml")]
    res = subprocess.run(cmd, cwd=str(site_src), capture_output=True, text=True, timeout=300)
    if res.returncode != 0:
        raise RuntimeError(f"mkdocs build failed: {(res.stderr or res.stdout)[-1200:]}")
    result = {
        "run_id": run_dir.name,
        "site_dir": str(cfg.html_dir),
        "index": str(cfg.html_dir / "index.html"),
        "guides": [g["scenario"].id for g in guides],
        "modules": sorted(by_module),
        "roles": sorted(by_role),
    }
    write_json(run_dir / "publish" / "site.json", result)
    log(f"site built: {cfg.html_dir}")
    return result
