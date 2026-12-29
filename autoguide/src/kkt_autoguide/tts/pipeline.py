"""Voice build: synthesize narration per step and build subtitle timeline."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ..config import Config
from ..util import read_json, resolve_run_dir, write_json
from .piper_provider import get_provider
from .subtitles import split_text_for_cues, write_srt, write_vtt


def build_voice(cfg: Config, run_ref: str | None = "latest", log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    run_meta = read_json(run_dir / "run.json")
    provider = get_provider(cfg)
    if not provider.available():
        raise RuntimeError(
            f"Piper voice model is missing: {provider.model_path}. "
            "Download it with: .venv/Scripts/python.exe -m piper.download_voices "
            f"--download-dir {cfg.home / 'assets/audio/voices'} fa_IR-gyro-medium"
        )
    max_chars = int(cfg.voice["subtitles"].get("max_chars_per_cue", 90))
    results: list[dict[str, Any]] = []

    for sc in run_meta.get("scenarios", []):
        scenario_dir = run_dir / "scenarios" / sc["id"]
        facts_path = scenario_dir / "facts.json"
        if not facts_path.is_file():
            continue
        facts = read_json(facts_path)
        if facts.get("status") != "passed":
            log(f"skip voice (scenario failed): {sc['id']}")
            continue
        narration_dir = scenario_dir / "narration"
        subtitles_dir = scenario_dir / "subtitles"
        narration_dir.mkdir(parents=True, exist_ok=True)

        cursor = 0.0
        cues: list[dict[str, Any]] = []
        clips: list[dict[str, Any]] = []
        for step in facts["steps"]:
            text = (step.get("narration") or "").strip()
            if not text:
                continue
            wav_rel = f"narration/step-{step['index']:02d}-{step['id']}.wav"
            wav_path = scenario_dir / wav_rel
            duration = provider.synthesize(text, wav_path)
            start = max(float(step["start_seconds"]) + 0.2, cursor + 0.15 if cursor else 0.0)
            end = start + duration
            cursor = end
            clips.append(
                {
                    "step_id": step["id"],
                    "index": step["index"],
                    "wav": wav_rel,
                    "text": text,
                    "start": round(start, 2),
                    "end": round(end, 2),
                    "duration": round(duration, 2),
                }
            )
            parts = split_text_for_cues(text, max_chars)
            total_chars = sum(len(p) for p in parts) or 1
            t = start
            for part in parts:
                part_dur = duration * len(part) / total_chars
                cues.append({"start": round(t, 2), "end": round(t + part_dur, 2), "text": part, "step_id": step["id"]})
                t += part_dur

        write_srt(cues, subtitles_dir / "guide.srt")
        write_vtt(cues, subtitles_dir / "guide.vtt")
        voice_facts = {
            "provider": provider.name,
            "offline": provider.offline,
            "language": cfg.voice["tts"]["language"],
            "clips": clips,
            "cues": cues,
            "subtitles": {"srt": "subtitles/guide.srt", "vtt": "subtitles/guide.vtt"},
            "audio_end_seconds": round(cursor, 2),
        }
        write_json(scenario_dir / "voice.json", voice_facts)
        log(f"voice built for {sc['id']}: {len(clips)} clips, {len(cues)} cues")
        results.append({"scenario_id": sc["id"], "clips": len(clips), "cues": len(cues), "audio_end_seconds": round(cursor, 2)})
    return {"run_id": run_dir.name, "scenarios": results}
