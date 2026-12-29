"""Quality Gate: block publication when any required check fails."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from ..config import Config
from ..util import read_json, resolve_run_dir, write_json
from ..video.composer import probe


def _ffmpeg_probe(cfg: Config, path: Path) -> dict[str, Any]:
    from ..video.composer import _ffmpeg_bin, _ffprobe_bin

    ffmpeg = _ffmpeg_bin(cfg)
    return probe(_ffprobe_bin(ffmpeg), path)


def _pdf_text_check(cfg: Config, pdf_path: Path, expected_terms: list[str]) -> dict[str, Any]:
    result: dict[str, Any] = {"path": str(pdf_path), "exists": pdf_path.is_file(), "searchable": None}
    if not pdf_path.is_file():
        return result
    result["size_bytes"] = pdf_path.stat().st_size
    raw = pdf_path.read_bytes()
    result["font_embedded"] = b"/FontFile" in raw
    try:
        from pypdf import PdfReader

        reader = PdfReader(str(pdf_path))
        text = "\n".join((page.extract_text() or "") for page in reader.pages)
        result["pages"] = len(reader.pages)
        result["text_chars"] = len(text.strip())
        result["searchable"] = len(text.strip()) > 200
        import unicodedata

        def norm(value: str) -> str:
            return " ".join(unicodedata.normalize("NFKC", value).replace("\u200c", " ").split())

        normalized_text = norm(text)
        result["terms_found"] = [t for t in expected_terms if norm(t) in normalized_text]
    except Exception as exc:
        result["note"] = f"pypdf not available or failed: {exc}"
    return result


def _scan_secret(cfg: Config, run_dir: Path) -> list[str]:
    secret = cfg.fixture_password()
    hits: list[str] = []
    for path in run_dir.rglob("*"):
        if not path.is_file() or path.suffix.lower() not in {".json", ".md", ".srt", ".vtt", ".html", ".txt"}:
            continue
        try:
            if secret in path.read_text(encoding="utf-8", errors="ignore"):
                hits.append(str(path.relative_to(run_dir)))
        except Exception:
            continue
    return hits


def approval_state(cfg: Config, run_id: str) -> dict[str, Any]:
    path = cfg.workspace / "approvals" / f"{run_id}.json"
    if path.is_file():
        try:
            data = read_json(path)
            return {"approved": bool(data.get("approved")), "reviewer": data.get("reviewer"), "date": data.get("date"), "file": str(path)}
        except Exception:
            pass
    return {"approved": False, "file": str(path)}


def run_quality_gate(cfg: Config, run_ref: str | None = "latest", log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    run_dir = resolve_run_dir(cfg.runs_dir, run_ref)
    run_meta = read_json(run_dir / "run.json")
    qcfg = cfg.output["quality"]
    checks: list[dict[str, Any]] = []

    def add(scope: str, name: str, ok: bool, detail: str = "") -> None:
        checks.append({"scope": scope, "check": name, "ok": bool(ok), "detail": detail})

    scenario_reports: list[dict[str, Any]] = []
    for sc in run_meta.get("scenarios", []):
        sid = sc["id"]
        scenario_dir = run_dir / "scenarios" / sid
        facts_path = scenario_dir / "facts.json"
        if not facts_path.is_file():
            add(sid, "facts_exist", False, "facts.json missing")
            continue
        facts = read_json(facts_path)
        passed = facts.get("status") == "passed"
        add(sid, "scenario_executed_without_error", passed, f"status={facts.get('status')}")
        steps = facts.get("steps", [])
        add(sid, "assertions_all_passed", all(a["ok"] for s in steps for a in s.get("assertions", [])))
        add(sid, "each_step_has_assertion", all(bool(s.get("assertions")) for s in steps if s["status"] == "passed"),
            f"{sum(1 for s in steps if s.get('assertions'))}/{len(steps)} steps")
        add(sid, "minimum_steps", len(steps) >= int(qcfg.get("min_step_count", 2)), f"steps={len(steps)}")
        role_ok = facts.get("role") in sc.get("roles", []) or facts.get("role") in sc.get("audience", [])
        add(sid, "role_matches_audience", role_ok, f"role={facts.get('role')}")
        if not passed:
            scenario_reports.append({"scenario_id": sid, "status": "failed", "checks": [c for c in checks if c["scope"] == sid]})
            continue

        add(sid, "raw_screenshots_exist", all((scenario_dir / s["screenshot_raw"]).is_file() for s in steps if s.get("screenshot_raw")) and len(steps) > 0)
        add(sid, "annotated_screenshots_exist", all((scenario_dir / s["screenshot_annotated"]).is_file() for s in steps if s.get("screenshot_annotated")),
            f"{sum(1 for s in steps if (scenario_dir / (s.get('screenshot_annotated') or '')).is_file())}/{len(steps)}")
        voice_ok = (scenario_dir / "voice.json").is_file()
        if voice_ok:
            voice = read_json(scenario_dir / "voice.json")
            add(sid, "narration_for_every_step", len(voice.get("clips", [])) == len(steps), f"{len(voice.get('clips', []))}/{len(steps)}")
            add(sid, "subtitles_exist", (scenario_dir / "subtitles" / "guide.srt").is_file() and (scenario_dir / "subtitles" / "guide.vtt").is_file())
            cues = voice.get("cues", [])
            add(sid, "subtitle_cues_exist", len(cues) > 0, f"cues={len(cues)}")
            if cues:
                overlap = any(cues[i]["end"] > cues[i + 1]["start"] + 0.05 for i in range(len(cues) - 1))
                add(sid, "subtitle_no_overlap", not overlap)
        else:
            add(sid, "voice_data_exists", False, "voice.json missing; run 'autoguide voice build'")

        narrated = cfg.video_dir / sid / "narrated.mp4"
        silent = cfg.video_dir / sid / "subtitle-only.mp4"
        if qcfg.get("require_both_video_versions", True):
            add(sid, "video_narrated_exists", narrated.is_file(), str(narrated))
            add(sid, "video_subtitle_only_exists", silent.is_file(), str(silent))
            if narrated.is_file():
                info = _ffmpeg_probe(cfg, narrated)
                streams = info.get("streams", [])
                add(sid, "video_narrated_has_audio", any(s.get("codec_type") == "audio" for s in streams))
                add(sid, "video_narrated_has_video", any(s.get("codec_type") == "video" for s in streams))
            if silent.is_file():
                info = _ffmpeg_probe(cfg, silent)
                streams = info.get("streams", [])
                audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
                add(sid, "video_subtitle_only_has_no_audio", len(audio_streams) == 0, f"audio_streams={len(audio_streams)}")
                add(sid, "video_subtitle_only_has_video", any(s.get("codec_type") == "video" for s in streams))
                if voice_ok:
                    dur = float(info.get("format", {}).get("duration", 0))
                    add(sid, "video_duration_covers_steps", dur >= float(facts.get("duration_seconds", 0)) - 0.5, f"video={dur:.1f}s ui={facts.get('duration_seconds')}s")
        scenario_reports.append({"scenario_id": sid, "status": "passed", "checks": [c for c in checks if c["scope"] == sid]})

    # Secret scan across run outputs
    secret_hits = _scan_secret(cfg, run_dir)
    add("global", "no_fixture_password_in_outputs", not secret_hits, ", ".join(secret_hits))

    # Published artifacts
    full_pdf = cfg.pdf_dir / "kkt-autoguide-full.pdf"
    titles = [sc["title"] for sc in run_meta.get("scenarios", [])]
    pdf_check = _pdf_text_check(cfg, full_pdf, titles)
    add("global", "pdf_full_exists", pdf_check["exists"])
    if pdf_check.get("searchable") is not None:
        add("global", "pdf_searchable_text", bool(pdf_check["searchable"]), f"text_chars={pdf_check.get('text_chars')}")
    add("global", "pdf_font_embedded", bool(pdf_check.get("font_embedded", False)))
    for sc in run_meta.get("scenarios", []):
        mod_pdf = cfg.pdf_dir / f"kkt-autoguide-{sc['module']}.pdf"
        add("global", f"pdf_module_{sc['module']}", mod_pdf.is_file(), str(mod_pdf))

    site_index = cfg.html_dir / "index.html"
    search_index = cfg.html_dir / "search" / "search_index.json"
    add("global", "site_index_exists", site_index.is_file())
    add("global", "site_search_index_exists", search_index.is_file())
    if search_index.is_file():
        try:
            data = read_json(search_index)
            docs = data.get("docs", []) if isinstance(data, dict) else []
            add("global", "site_has_guide_pages", any("guides/" in str(d.get("location", "")) for d in docs), f"docs={len(docs)}")
        except Exception as exc:
            add("global", "site_has_guide_pages", False, str(exc)[:200])

    passed_all = all(c["ok"] for c in checks)
    approval = approval_state(cfg, run_dir.name)
    publish_status = "approved" if (passed_all and approval["approved"]) else ("needs_review" if passed_all else "failed")
    report = {
        "run_id": run_dir.name,
        "generated_at": time_now(),
        "overall_status": "passed" if passed_all else "failed",
        "publish_status": publish_status,
        "approval": approval,
        "checks_total": len(checks),
        "checks_passed": sum(1 for c in checks if c["ok"]),
        "failed_checks": [c for c in checks if not c["ok"]],
        "checks": checks,
        "scenarios": scenario_reports,
        "pdf": pdf_check,
        "videos_dir": str(cfg.video_dir),
        "site_dir": str(cfg.html_dir),
    }
    write_json(run_dir / "quality" / "report.json", report)

    # Markdown summary
    md = [f"# گزارش کنترل کیفیت — {run_dir.name}", "", f"- وضعیت کلی: **{report['overall_status']}**",
          f"- وضعیت انتشار: **{publish_status}**", f"- بررسی‌های موفق: {report['checks_passed']} از {report['checks_total']}", ""]
    if report["failed_checks"]:
        md += ["## بررسی‌های ناموفق", ""]
        for c in report["failed_checks"]:
            md.append(f"- [{c['scope']}] {c['check']} — {c['detail']}")
        md.append("")
    md += ["## همه بررسی‌ها", "", "| محدوده | بررسی | نتیجه | جزئیات |", "|---|---|---|---|"]
    for c in checks:
        md.append(f"| {c['scope']} | {c['check']} | {'✅' if c['ok'] else '❌'} | {c['detail']} |")
    md.append("")
    cfg.reports_dir.mkdir(parents=True, exist_ok=True)
    (cfg.reports_dir / f"quality-{run_dir.name}.md").write_text("\n".join(md), encoding="utf-8")
    (cfg.reports_dir / "quality-latest.md").write_text("\n".join(md), encoding="utf-8")
    log(f"quality gate: {report['overall_status']} ({report['checks_passed']}/{report['checks_total']}), publish={publish_status}")
    return report


def time_now() -> str:
    from ..util import now_iso

    return now_iso()
