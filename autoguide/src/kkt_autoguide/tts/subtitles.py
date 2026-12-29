"""Persian subtitle generation (SRT + WebVTT)."""

from __future__ import annotations

import re
from pathlib import Path


def _fmt_srt(seconds: float) -> str:
    ms = max(0, int(round(seconds * 1000)))
    h, rem = divmod(ms, 3600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _fmt_vtt(seconds: float) -> str:
    return _fmt_srt(seconds).replace(",", ".")


def write_srt(cues: list[dict], path: Path) -> None:
    lines: list[str] = []
    for i, cue in enumerate(cues, start=1):
        lines.append(str(i))
        lines.append(f"{_fmt_srt(cue['start'])} --> {_fmt_srt(cue['end'])}")
        lines.append(cue["text"])
        lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def write_vtt(cues: list[dict], path: Path) -> None:
    lines = ["WEBVTT", ""]
    for i, cue in enumerate(cues, start=1):
        lines.append(str(i))
        lines.append(f"{_fmt_vtt(cue['start'])} --> {_fmt_vtt(cue['end'])}")
        lines.append(cue["text"])
        lines.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


def split_text_for_cues(text: str, max_chars: int = 90) -> list[str]:
    text = " ".join(text.split())
    if len(text) <= max_chars:
        return [text] if text else []
    parts = re.split(r"(?<=[.!؟؛:])\s+", text)
    cues: list[str] = []
    current = ""
    for part in parts:
        part = part.strip()
        if not part:
            continue
        if not current:
            current = part
        elif len(current) + 1 + len(part) <= max_chars:
            current = f"{current} {part}"
        else:
            cues.append(current)
            current = part
    if current:
        cues.append(current)
    # Hard split any remaining long chunk.
    final: list[str] = []
    for cue in cues:
        while len(cue) > max_chars:
            cut = cue.rfind(" ", 0, max_chars)
            if cut <= 0:
                cut = max_chars
            final.append(cue[:cut].strip())
            cue = cue[cut:].strip()
        if cue:
            final.append(cue)
    return final
