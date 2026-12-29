"""Training-center catalog builder: a structured JSON feed of the guides + media.

The in-app Training Center (module `training`) reads this catalog through the
backend sync command. Media files are copied next to the catalog under
``media/`` and referenced by paths relative to that folder.
"""

from __future__ import annotations

import shutil
from datetime import datetime
from pathlib import Path
from typing import Any

from ..config import Config
from ..util import read_json, resolve_run_dir, write_json
from .site import _load_guides


def _copy_file(src: Path, dst: Path) -> bool:
    if not src.is_file():
        return False
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)
    return True


def _pdf_by_module(run_dir: Path) -> dict[str, Path]:
    """Map module id -> per-module PDF path from the run's pdf.json."""
    out: dict[str, Path] = {}
    pdf_json = run_dir / "publish" / "pdf.json"
    if not pdf_json.is_file():
        return out
    data = read_json(pdf_json)
    for entry in data.get("pdfs", []):
        pid = str(entry.get("id") or "")
        path = Path(str(entry.get("path") or ""))
        if pid and pid != "full" and path.is_file():
            out[pid] = path
    return out


def build_training_catalog(cfg: Config, run_ref: str | None = "latest", log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    guides = _load_guides(cfg, run_dir)
    if not guides:
        raise RuntimeError("No passed scenarios with content found; nothing to build for the Training Center")

    out_dir = cfg.output_dir / "training"
    media_dir = out_dir / "media"
    if out_dir.exists():
        shutil.rmtree(out_dir)
    media_dir.mkdir(parents=True, exist_ok=True)

    pdf_map = _pdf_by_module(run_dir)
    copied_pdfs: set[str] = set()
    catalog_guides: list[dict[str, Any]] = []
    system_version = str(cfg.output["guides"].get("system_version") or "")

    for item in guides:
        scenario = item["scenario"]
        scenario_dir = item["scenario_dir"]
        facts = item["facts"]
        guide = item["guide"]
        sid = scenario.id
        module = scenario.module

        # Images (annotated screenshots per step)
        images: dict[int, str] = {}
        for idx_key, rel in (guide.get("images") or {}).items():
            src = scenario_dir / "content" / rel
            name = Path(rel).name
            if _copy_file(src, media_dir / sid / "images" / name):
                images[int(idx_key)] = f"{sid}/images/{name}"

        steps: list[dict[str, Any]] = []
        for step in facts.get("steps", []):
            idx = int(step.get("index", 0))
            steps.append(
                {
                    "index": idx,
                    "narration": (step.get("narration") or "").strip(),
                    "ui_text": step.get("ui_text") or None,
                    "image": images.get(idx),
                }
            )

        # Videos + subtitles
        videos: dict[str, str | None] = {
            "narrated": None,
            "subtitle_only": None,
            "srt": None,
            "vtt": None,
        }
        for key, filename in (
            ("narrated", "narrated.mp4"),
            ("subtitle_only", "subtitle-only.mp4"),
        ):
            src = cfg.video_dir / sid / filename
            if _copy_file(src, media_dir / sid / "videos" / filename):
                videos[key] = f"{sid}/videos/{filename}"
        for key, filename in (("srt", "guide.srt"), ("vtt", "guide.vtt")):
            src = scenario_dir / "subtitles" / filename
            if _copy_file(src, media_dir / sid / "videos" / filename):
                videos[key] = f"{sid}/videos/{filename}"

        # Per-module PDF (one file shared by every guide of the module)
        pdf_rel: str | None = None
        pdf_src = pdf_map.get(module)
        if pdf_src is not None:
            pdf_name = pdf_src.name
            if module not in copied_pdfs:
                if _copy_file(pdf_src, media_dir / "pdf" / pdf_name):
                    copied_pdfs.add(module)
                else:
                    pdf_name = ""
            if pdf_name and (media_dir / "pdf" / pdf_name).is_file():
                pdf_rel = f"pdf/{pdf_name}"

        catalog_guides.append(
            {
                "scenario_id": sid,
                "title": scenario.title,
                "module": module,
                "roles": list(scenario.audience.roles),
                "role_labels": [cfg.role_label(r) for r in scenario.audience.roles],
                "goal": scenario.goal or "",
                "description": scenario.description or "",
                "preconditions": list(scenario.preconditions),
                "steps": steps,
                "expected_result": scenario.expected_result or "",
                "common_errors": list(scenario.common_errors),
                "security_note": scenario.security_note or "",
                "videos": videos,
                "pdf": pdf_rel,
                "generated_at": guide.get("generated_at") or "",
                "system_version": system_version,
            }
        )
        log(f"training catalog: {sid}")

    catalog = {
        "run_id": run_dir.name,
        "generated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "system_version": system_version,
        "guides": catalog_guides,
    }
    write_json(out_dir / "training_catalog.json", catalog)
    result = {
        "run_id": run_dir.name,
        "output_dir": str(out_dir),
        "catalog": str(out_dir / "training_catalog.json"),
        "guides": len(catalog_guides),
    }
    write_json(run_dir / "publish" / "training_catalog.json", result)
    log(f"training catalog built: {out_dir} ({len(catalog_guides)} guides)")
    return result
