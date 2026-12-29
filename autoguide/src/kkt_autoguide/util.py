"""Shared helpers: JSON IO, timestamps, run folders, Persian digits, redaction."""

from __future__ import annotations

import json
import re
import shutil
from datetime import datetime
from pathlib import Path
from typing import Any

FA_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")


def fa_num(value: int | str) -> str:
    return str(value).translate(FA_DIGITS)


def now_iso() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def write_json(path: Path, data: Any) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def latest_run_dir(runs_dir: Path) -> Path:
    if not runs_dir.is_dir():
        raise FileNotFoundError(f"No runs found in {runs_dir}")
    candidates = [p for p in runs_dir.iterdir() if p.is_dir() and (p / "run.json").is_file()]
    if not candidates:
        raise FileNotFoundError(f"No completed runs found in {runs_dir}")
    return max(candidates, key=lambda p: p.stat().st_mtime)


def resolve_run_dir(runs_dir: Path, ref: str | None) -> Path:
    if not ref or ref == "latest":
        return latest_run_dir(runs_dir)
    p = Path(ref)
    if p.is_dir() and (p / "run.json").is_file():
        return p
    candidate = runs_dir / ref
    if candidate.is_dir():
        return candidate
    raise FileNotFoundError(f"Run not found: {ref}")


def slugify(value: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_.-]+", "-", value).strip("-")


def cmdline_exe(name: str) -> str | None:
    return shutil.which(name)


SECRET_PATTERNS = [
    re.compile(r"(?i)(password\s*[:=]\s*)(\S+)"),
    re.compile(r"(?i)(authorization\s*[:=]\s*bearer\s+)(\S+)"),
    re.compile(r"(?i)(token\s*[:=]\s*)([A-Za-z0-9._-]{12,})"),
]


def redact_text(text: str, extra_secrets: list[str] | None = None) -> str:
    """Mask obvious secrets in logs/reports."""
    out = text
    for secret in extra_secrets or []:
        if secret:
            out = out.replace(secret, "***")
    for pat in SECRET_PATTERNS:
        out = pat.sub(lambda m: m.group(1) + "***", out)
    return out
