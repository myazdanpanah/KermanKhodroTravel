"""Persian Content Builder: create the guide text for each executed scenario."""

from __future__ import annotations

import shutil
from datetime import datetime
from pathlib import Path
from typing import Any

from ..config import Config
from ..scenarios import find_scenario, Scenario
from ..util import fa_num, read_json, resolve_run_dir, write_json


def _copy_images(scenario_dir: Path, content_dir: Path, steps: list[dict[str, Any]]) -> dict[int, str]:
    images: dict[int, str] = {}
    img_dir = content_dir / "images"
    img_dir.mkdir(parents=True, exist_ok=True)
    for step in steps:
        rel = step.get("screenshot_annotated")
        if not rel:
            continue
        src = scenario_dir / rel
        if not src.is_file():
            continue
        name = src.name
        shutil.copy2(src, img_dir / name)
        images[step["index"]] = f"images/{name}"
    return images


def build_guide_markdown(cfg: Config, scenario: Scenario, facts: dict[str, Any], images: dict[int, str]) -> str:
    guides = cfg.output["guides"]
    generated = datetime.now().strftime("%Y-%m-%d")
    role_labels = "، ".join(cfg.role_label(r) for r in scenario.audience.roles)
    preconditions = "\n".join(f"- {p}" for p in scenario.preconditions) or "- حساب کاربری فعال در سامانه"
    errors = scenario.common_errors or [
        {"problem": "پیام خطا هنگام اجرای مرحله", "solution": "اطلاعات واردشده را بررسی کنید و مرحله را دوباره تکرار کنید."}
    ]
    lines: list[str] = []
    lines.append(f"# {scenario.title}")
    lines.append("")
    lines.append(f"**ماژول:** {scenario.module}")
    lines.append("")
    lines.append(f"**نقش‌های مجاز:** {role_labels}")
    lines.append("")
    if scenario.goal:
        lines.append(f"**هدف:** {scenario.goal}")
        lines.append("")
    if scenario.description:
        lines.append(scenario.description)
        lines.append("")
    lines.append("## پیش‌نیازها")
    lines.append("")
    lines.append(preconditions)
    lines.append("")
    lines.append("## مراحل")
    lines.append("")
    for step in facts["steps"]:
        narr = (step.get("narration") or "").strip() or "مرحله را مطابق تصویر انجام دهید."
        lines.append(f"### مرحله {fa_num(step['index'])}: {narr}")
        lines.append("")
        img = images.get(step["index"])
        if img:
            lines.append(f"![مرحله {fa_num(step['index'])}]({img})")
            lines.append("")
        lines.append(f"{fa_num(step['index'])}. {narr}")
        lines.append("")
        if step.get("ui_text"):
            lines.append(f"> متن واقعی رابط کاربری: «{step['ui_text']}»")
            lines.append("")
    lines.append("## نتیجه مورد انتظار")
    lines.append("")
    lines.append(scenario.expected_result or "مراحل بدون خطا انجام می‌شوند و نتیجه در صفحه نمایش داده می‌شود.")
    lines.append("")
    lines.append("## خطاهای رایج و روش رفع آن‌ها")
    lines.append("")
    for err in errors:
        lines.append(f"- **{err.get('problem', '')}:** {err.get('solution', '')}")
    lines.append("")
    lines.append("## نکته امنیتی و محدودیت دسترسی")
    lines.append("")
    lines.append(scenario.security_note or "این راهنما فقط برای نقش‌های مجاز است. دسترسی واقعی کاربر در سامانه ملاک است.")
    lines.append("")
    lines.append("---")
    lines.append("")
    lines.append(f"تاریخ تولید: {generated} | نسخه سامانه: {guides['system_version']} | شناسه اجرا: {facts.get('run_id', '')}")
    lines.append("")
    return "\n".join(lines)


def build_content(cfg: Config, run_ref: str | None = "latest", log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    run_meta = read_json(run_dir / "run.json")
    guides_meta: list[dict[str, Any]] = []
    for sc in run_meta.get("scenarios", []):
        scenario_dir = run_dir / "scenarios" / sc["id"]
        facts_path = scenario_dir / "facts.json"
        if not facts_path.is_file():
            continue
        facts = read_json(facts_path)
        if facts.get("status") != "passed":
            log(f"skip content (scenario failed): {sc['id']}")
            continue
        scenario = find_scenario(cfg, sc["id"])
        facts["run_id"] = run_dir.name
        content_dir = scenario_dir / "content"
        content_dir.mkdir(parents=True, exist_ok=True)
        images = _copy_images(scenario_dir, content_dir, facts["steps"])
        md = build_guide_markdown(cfg, scenario, facts, images)
        (content_dir / "guide.md").write_text(md, encoding="utf-8")
        guide = {
            "scenario_id": scenario.id,
            "title": scenario.title,
            "module": scenario.module,
            "roles": scenario.audience.roles,
            "role_labels": [cfg.role_label(r) for r in scenario.audience.roles],
            "goal": scenario.goal,
            "images": images,
            "markdown": "content/guide.md",
            "generated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
            "system_version": cfg.output["guides"]["system_version"],
        }
        write_json(content_dir / "guide.json", guide)
        guides_meta.append(guide)
        log(f"content built for {sc['id']}")
    return {"run_id": run_dir.name, "guides": [g["scenario_id"] for g in guides_meta]}
