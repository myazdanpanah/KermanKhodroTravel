"""Image Annotator: step badge, highlight box, caption with Persian RTL shaping.

Raw screenshots are never modified. Annotated copies go to annotated/.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from ..config import Config
from ..util import fa_num, read_json, resolve_run_dir, write_json


def _font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size=size)  # RAQM (default) shapes Persian RTL text


def _wrap_rtl(text: str, font: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    probe = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    for word in words:
        candidate = f"{current} {word}".strip()
        if not current or probe.textlength(candidate, font=font, direction="rtl", language="fa") <= max_width:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines[:3]


def annotate_image(
    cfg: Config,
    raw_path: Path,
    out_path: Path,
    step_number: int,
    caption: str,
    rect: dict[str, float] | None,
    viewport: dict[str, int] | None = None,
) -> None:
    cfg_ann = cfg.capture["annotation"]
    branding = cfg.branding
    accent = cfg_ann.get("accent_color", "#E5484D")
    accent_rgb = tuple(int(accent.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
    navy = tuple(int(branding["navy_color"].lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
    blue = tuple(int(branding["primary_color"].lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))

    image = Image.open(raw_path).convert("RGBA")
    width, height = image.size
    overlay = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Highlight rectangle around the target control.
    if cfg_ann.get("highlight", True) and rect:
        x = max(2, int(rect["x"]) - 6)
        y = max(2, int(rect["y"]) - 6)
        x2 = min(width - 2, int(rect["x"] + rect["width"]) + 6)
        y2 = min(height - 2, int(rect["y"] + rect["height"]) + 6)
        if x2 > x and y2 > y:
            draw.rounded_rectangle((x - 3, y - 3, x2 + 3, y2 + 3), radius=12, fill=(255, 255, 255, 235))
            draw.rounded_rectangle((x, y, x2, y2), radius=10, outline=accent_rgb + (255,), width=5)
            # Small pointer triangle from the right side towards the control.
            cy = (y + y2) // 2
            draw.polygon([(min(width - 2, x2 + 2), cy), (min(width - 2, x2 + 24), cy - 15), (min(width - 2, x2 + 24), cy + 15)], fill=accent_rgb + (255,))

    # Caption band (bottom).
    caption_text = (caption or "").strip()
    if cfg_ann.get("caption", True) and caption_text:
        font_medium = _font(cfg.path(branding["font_medium"]), 27)
        pad = 22
        max_text_width = width - 2 * (pad + 30)
        lines = _wrap_rtl(caption_text, font_medium, max_text_width)
        line_height = 40
        band_h = max(84, pad * 2 + line_height * len(lines))
        margin = 22
        band = Image.new("RGBA", (width, band_h), (0, 0, 0, 0))
        bdraw = ImageDraw.Draw(band)
        bdraw.rounded_rectangle((margin, 0, width - margin, band_h - 1), radius=18, fill=navy + (226,))
        bdraw.rounded_rectangle((margin, 0, width - margin, band_h - 1), radius=18, outline=blue + (170,), width=2)
        ty = pad
        for line in lines:
            bdraw.text(
                (width - margin - 26, ty),
                line,
                font=font_medium,
                fill=(255, 255, 255, 255),
                direction="rtl",
                language="fa",
                anchor="ra",
            )
            ty += line_height
        overlay.alpha_composite(band, (0, height - band_h - margin))

    # Step badge (top-right for RTL).
    badge = cfg_ann.get("badge_position", "top-right")
    r = 34
    if badge == "top-right":
        cx, cy = width - 78, 78
    elif badge == "top-left":
        cx, cy = 78, 78
    else:
        cx, cy = width // 2, 78
    draw.ellipse((cx - r - 4, cy - r - 4, cx + r + 4, cy + r + 4), fill=(255, 255, 255, 245))
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=accent_rgb + (255,))
    font_bold = _font(cfg.path(branding["font_bold"]), 38)
    draw.text((cx, cy - 1), fa_num(step_number), font=font_bold, fill=(255, 255, 255, 255), anchor="mm")

    composed = Image.alpha_composite(image, overlay).convert("RGB")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    composed.save(out_path, "PNG", optimize=True)


def annotate_run(cfg: Config, run_ref: str | None = "latest", log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    run_meta = read_json(run_dir / "run.json")
    total = 0
    for sc in run_meta.get("scenarios", []):
        scenario_dir = run_dir / "scenarios" / sc["id"]
        facts_path = scenario_dir / "facts.json"
        if not facts_path.is_file():
            continue
        facts = read_json(facts_path)
        if facts.get("status") != "passed":
            log(f"skip annotation (scenario failed): {sc['id']}")
            continue
        for step in facts["steps"]:
            raw_rel = step.get("screenshot_raw")
            if not raw_rel:
                continue
            raw_path = scenario_dir / raw_rel
            if not raw_path.is_file():
                continue
            out_name = Path(raw_rel).name.replace(".raw.png", ".annotated.png")
            out_rel = f"annotated/{out_name}"
            annotate_image(
                cfg,
                raw_path,
                scenario_dir / out_rel,
                step["index"],
                step.get("narration", ""),
                step.get("rect"),
            )
            step["screenshot_annotated"] = out_rel
            total += 1
        write_json(facts_path, facts)
    log(f"annotated {total} screenshots in {run_dir.name}")
    return {"run_id": run_dir.name, "annotated": total}
