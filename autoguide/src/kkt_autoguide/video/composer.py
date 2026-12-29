"""Video Composer: burn Persian subtitles (RTL PNG overlays) and narration with FFmpeg.

Two mandatory versions per scenario:
- narrated: video + burned subtitles + Persian AI narration
- subtitle-only: video + burned subtitles, no audio stream
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from ..config import Config
from ..util import read_json, resolve_run_dir, write_json


def _ffmpeg_bin(cfg: Config) -> str:
    name = cfg.voice["video"].get("ffmpeg", "ffmpeg")
    path = shutil.which(name) or shutil.which("ffmpeg")
    if not path:
        raise RuntimeError("ffmpeg was not found on PATH")
    return path


def _ffprobe_bin(ffmpeg: str) -> str:
    candidate = Path(ffmpeg).with_name("ffprobe.exe" if ffmpeg.lower().endswith(".exe") else "ffprobe")
    if candidate.is_file():
        return str(candidate)
    found = shutil.which("ffprobe")
    if not found:
        raise RuntimeError("ffprobe was not found next to ffmpeg or on PATH")
    return found


def probe(ffprobe: str, path: Path) -> dict[str, Any]:
    out = subprocess.check_output(
        [ffprobe, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
        text=True, encoding="utf-8",
    )
    return json.loads(out)


def _font(path: Path, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(path), size=size)  # RAQM (default) shapes Persian RTL text


def _wrap(text: str, font, width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    probe = ImageDraw.Draw(Image.new("RGB", (8, 8)))
    for w in words:
        cand = f"{current} {w}".strip()
        if not current or probe.textlength(cand, font=font, direction="rtl", language="fa") <= width:
            current = cand
        else:
            lines.append(current)
            current = w
    if current:
        lines.append(current)
    return lines[:3]


def render_subtitle_png(cfg: Config, text: str, out_path: Path) -> None:
    video_cfg = cfg.voice["video"]
    width = int(video_cfg["size"]["width"])
    bar_h = int(video_cfg["subtitle_bar_height"])
    branding = cfg.branding
    navy = tuple(int(branding["navy_color"].lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
    blue = tuple(int(branding["primary_color"].lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
    img = Image.new("RGBA", (width, bar_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    margin = 30
    draw.rounded_rectangle((margin, 8, width - margin, bar_h - 8), radius=20, fill=navy + (232,), outline=blue + (180,), width=2)
    font = _font(cfg.path(branding["font_medium"]), 30)
    lines = _wrap(text, font, width - 2 * margin - 70)
    line_h = 42
    total_h = line_h * len(lines)
    y = (bar_h - total_h) // 2 - 2
    for line in lines:
        draw.text((width - margin - 34, y), line, font=font, fill=(255, 255, 255, 255), direction="rtl", language="fa", anchor="ra")
        y += line_h
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "PNG")


def compose_scenario(cfg: Config, scenario_dir: Path, scenario_id: str, log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    video_cfg = cfg.voice["video"]
    ffmpeg = _ffmpeg_bin(cfg)
    ffprobe = _ffprobe_bin(ffmpeg)
    raw_video = scenario_dir / "video" / "raw.webm"
    if not raw_video.is_file():
        raise RuntimeError(f"raw video missing for {scenario_id}: {raw_video}")
    if not (scenario_dir / "voice.json").is_file():
        raise RuntimeError(f"voice data missing for {scenario_id}; run 'autoguide voice build' first")
    voice = read_json(scenario_dir / "voice.json")
    facts = read_json(scenario_dir / "facts.json")

    info = probe(ffprobe, raw_video)
    video_dur = float(info["format"]["duration"])
    W = int(video_cfg["size"]["width"])
    H = int(video_cfg["size"]["height"])
    bar_h = int(video_cfg["subtitle_bar_height"])
    fps = int(video_cfg.get("fps", 25))
    cues = voice.get("cues", [])
    clips = voice.get("clips", [])
    audio_end = float(voice.get("audio_end_seconds", 0.0))
    total_dur = max(video_dur, audio_end + 0.6) if clips else video_dur

    # Subtitle overlay PNGs
    cue_dir = scenario_dir / "subtitles" / "png"
    cue_dir.mkdir(parents=True, exist_ok=True)
    cue_pngs: list[Path] = []
    for i, cue in enumerate(cues, start=1):
        png = cue_dir / f"cue-{i:02d}.png"
        render_subtitle_png(cfg, cue["text"], png)
        cue_pngs.append(png)

    extra = max(0.0, total_dur - video_dur)
    v_chain = (
        f"[0:v]scale={W}:{H}:force_original_aspect_ratio=decrease,"
        f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0B2A4A,fps={fps}"
        + (f",tpad=stop_mode=clone:stop_duration={extra:.2f}" if extra > 0.05 else "")
        + "[v0]"
    )
    parts = [v_chain]
    last = "v0"
    for i, cue in enumerate(cues):
        inp_index = 1 + i
        out_label = f"v{i + 1}"
        parts.append(
            f"[{last}][{inp_index}:v]overlay=0:{H - bar_h}:enable='between(t,{cue['start']:.2f},{cue['end']:.2f})'[{out_label}]"
        )
        last = out_label

    inputs: list[str] = ["-i", str(raw_video)]
    for png in cue_pngs:
        inputs += ["-i", str(png)]

    out_dir = cfg.video_dir / scenario_id
    out_dir.mkdir(parents=True, exist_ok=True)
    outputs: dict[str, str] = {}

    # 1) subtitle-only (no audio stream)
    so_path = out_dir / "subtitle-only.mp4"
    cmd = [
        ffmpeg, "-y", "-hide_banner", "-loglevel", "error", *inputs,
        "-filter_complex", ";".join(parts),
        "-map", f"[{last}]", "-an",
        "-t", f"{total_dur:.2f}",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", str(so_path),
    ]
    subprocess.run(cmd, check=True, timeout=600)
    outputs["subtitle_only"] = str(so_path)

    # 2) narrated (burned subtitles + narration audio)
    if clips:
        n_inputs = list(inputs)
        audio_labels: list[str] = []
        audio_filters: list[str] = []
        for j, clip in enumerate(clips):
            wav = scenario_dir / clip["wav"]
            n_inputs += ["-i", str(wav)]
            idx = 1 + len(cue_pngs) + j
            label = f"a{j}"
            delay_ms = int(round(float(clip["start"]) * 1000))
            audio_filters.append(f"[{idx}:a]adelay={delay_ms}|{delay_ms}[{label}]")
            audio_labels.append(f"[{label}]")
        amix = (
            "".join(audio_labels)
            + f"amix=inputs={len(audio_labels)}:normalize=0:duration=longest,apad,atrim=0:{total_dur:.2f},aformat=sample_rates=44100:channel_layouts=stereo[aout]"
        )
        n_parts = parts + audio_filters + [amix]
        narrated_path = out_dir / "narrated.mp4"
        cmd = [
            ffmpeg, "-y", "-hide_banner", "-loglevel", "error", *n_inputs,
            "-filter_complex", ";".join(n_parts),
            "-map", f"[{last}]", "-map", "[aout]",
            "-t", f"{total_dur:.2f}",
            "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "160k", "-ar", "44100",
            "-movflags", "+faststart", str(narrated_path),
        ]
        subprocess.run(cmd, check=True, timeout=600)
        outputs["narrated"] = str(narrated_path)

    # Subtitles + metadata next to the videos
    for name in ("guide.srt", "guide.vtt"):
        src = scenario_dir / "subtitles" / name
        if src.is_file():
            shutil.copy2(src, out_dir / name)

    result = {
        "scenario_id": scenario_id,
        "versions": outputs,
        "video_duration_seconds": round(video_dur, 2),
        "output_duration_seconds": round(total_dur, 2),
        "subtitle_cues": len(cues),
        "narration_clips": len(clips),
        "raw_video": str(raw_video),
        "steps": len(facts.get("steps", [])),
    }
    write_json(scenario_dir / "video_build.json", result)
    log(f"video built for {scenario_id}: {list(outputs)}")
    return result


def build_videos(cfg: Config, run_ref: str | None = "latest", log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    run_meta = read_json(run_dir / "run.json")
    results = []
    for sc in run_meta.get("scenarios", []):
        scenario_dir = run_dir / "scenarios" / sc["id"]
        facts_path = scenario_dir / "facts.json"
        if not facts_path.is_file():
            continue
        facts = read_json(facts_path)
        if facts.get("status") != "passed":
            log(f"skip video (scenario failed): {sc['id']}")
            continue
        results.append(compose_scenario(cfg, scenario_dir, sc["id"], log=log))
    return {"run_id": run_dir.name, "videos": results}
