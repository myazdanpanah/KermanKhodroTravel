"""Capture Manager: naming and lookup of raw captures (never overwrites raw files)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ..config import Config
from ..util import read_json, resolve_run_dir


def raw_screenshot(scenario_dir: Path, step: dict[str, Any]) -> Path | None:
    rel = step.get("screenshot_raw")
    if not rel:
        return None
    path = scenario_dir / rel
    return path if path.is_file() else None


def annotated_screenshot(scenario_dir: Path, step: dict[str, Any]) -> Path | None:
    rel = step.get("screenshot_annotated")
    if not rel:
        return None
    path = scenario_dir / rel
    return path if path.is_file() else None


def scenario_dirs_for_run(cfg: Config, run_ref: str | None = "latest") -> tuple[Path, dict[str, Any]]:
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    return run_dir, read_json(run_dir / "run.json")
