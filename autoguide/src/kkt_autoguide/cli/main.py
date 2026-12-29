"""KKT AutoGuide command line interface."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from ..config import load_config
from ..util import now_iso, read_json, resolve_run_dir, write_json


def _print(payload: Any) -> None:
    print(json.dumps(payload, ensure_ascii=False, indent=2))


def _log(msg: str) -> None:
    print(f"[autoguide] {msg}", flush=True)


def _select_scenarios(cfg, scenario_id: str | None, module: str | None, run_all: bool):
    from ..scenarios import find_scenario, load_all

    if scenario_id:
        ids = scenario_id if isinstance(scenario_id, (list, tuple)) else [scenario_id]
        return [find_scenario(cfg, sid) for sid in ids]
    all_scenarios = load_all(cfg)
    if module:
        return [s for s in all_scenarios if s.module == module]
    if run_all:
        return all_scenarios
    return []


def _update_catalog(cfg, run_id: str, status: str) -> None:
    path = cfg.catalog_dir / "catalog.json"
    if not path.is_file():
        return
    catalog = read_json(path)
    run_meta = read_json(cfg.runs_dir / run_id / "run.json")
    done = {s["id"] for s in run_meta.get("scenarios", []) if s["status"] == "passed"}
    for cap in catalog.get("capabilities", []):
        if cap["id"] in done:
            cap["runtime_verified"] = True
            cap["verified_at"] = now_iso()
            cap["run_id"] = run_id
            cap["status"] = "published" if status == "published" else "scenario_ready"
        elif status == "published":
            for sg in cap.get("scenarios", []):
                if sg in done and cap.get("status") == "scenario_ready":
                    cap["status"] = "published"
    write_json(path, catalog)


def cmd_run(args, cfg) -> int:
    from ..browser import run_scenarios
    from ..permissions import build_permission_map, probe_runtime
    from ..runtime import RuntimeHandle, seed_fixture, start_runtime

    scenarios = _select_scenarios(cfg, args.scenario, args.module, args.all)
    if not scenarios:
        _print({"ok": False, "error": "select a scenario id, --module <name> or --all"})
        return 2
    _log(f"seeding AutoGuide test users in '{cfg.fixture['company_name']}'")
    fixture = seed_fixture(cfg)
    _log(f"fixture ready: {len(fixture['users'])} users")
    handle = start_runtime(cfg, log=_log)
    try:
        _log("probing role and permission model in runtime")
        runtime_map = probe_runtime(cfg, handle.frontend_url)
        build_permission_map(cfg, runtime=runtime_map, log=_log)

        _log(f"running {len(scenarios)} scenario(s) sequentially (workers=1)")
        run_meta = run_scenarios(cfg, scenarios, run_id=args.run_id, log=_log)
        run_id = run_meta["run_id"]
        _update_catalog(cfg, run_id, "scenario_ready")
        _log(f"run {run_id}: {run_meta['status']}")
        _print(
            {
                "ok": run_meta["status"] == "passed",
                "run_id": run_id,
                "status": run_meta["status"],
                "scenarios": run_meta["scenarios"],
                "run_dir": str(cfg.runs_dir / run_id),
            }
        )
        return 0 if run_meta["status"] == "passed" else 1
    finally:
        if not args.keep_running:
            handle.stop()
            _log("runtime stopped (services that AutoGuide started were stopped; reused services stay running)")

        else:
            _log("runtime left running as requested")


def run_pipeline(args, cfg) -> int:
    from ..annotate import annotate_run
    from ..content import build_content
    from ..publishers import build_pdf, build_site, build_training_catalog
    from ..quality import run_quality_gate
    from ..reporting import build_run_report
    from ..tts import build_voice
    from ..video import build_videos

    scenarios = _select_scenarios(cfg, args.scenario, args.module, args.all)
    if not scenarios:
        _print({"ok": False, "error": "select a scenario id, --module <name> or --all"})
        return 2
    rc = cmd_run(argparse.Namespace(scenario=args.scenario, module=args.module, all=args.all, run_id=args.run_id, keep_running=False), cfg)
    if rc != 0:
        _log("run failed; pipeline stopped before publishing")
        return rc
    # Find newest run
    run_dir = max((p for p in cfg.runs_dir.iterdir() if p.is_dir() and (p / "run.json").is_file()), key=lambda p: p.stat().st_mtime)
    run_id = run_dir.name
    annotate_run(cfg, run_id, log=_log)
    build_content(cfg, run_id, log=_log)
    build_voice(cfg, run_id, log=_log)
    build_videos(cfg, run_id, log=_log)
    build_pdf(cfg, run_id, log=_log)
    build_site(cfg, run_id, log=_log)
    build_training_catalog(cfg, run_id, log=_log)
    report = run_quality_gate(cfg, run_id, log=_log)
    if report["overall_status"] == "passed":
        _update_catalog(cfg, run_id, "published" if report["publish_status"] == "approved" else "scenario_ready")
    built = build_run_report(cfg, run_id)
    _print(
        {
            "ok": report["overall_status"] == "passed",
            "run_id": run_id,
            "quality": {"status": report["overall_status"], "publish_status": report["publish_status"], "passed": report["checks_passed"], "total": report["checks_total"]},
            "failed_checks": report["failed_checks"],
            "artifacts": built["artifacts"],
            "report": built["html"],
        }
    )
    return 0 if report["overall_status"] == "passed" else 1


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="autoguide", description="KKT AutoGuide — تولید خودکار راهنمای کاربری")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("doctor", help="بررسی تنظیمات و وابستگی‌ها")

    sub.add_parser("inspect", help="تحلیل Repository و تولید inspection.json")

    p = sub.add_parser("catalog", help="کاتالوگ قابلیت‌ها")
    csub = p.add_subparsers(dest="catalog_cmd", required=True)
    csub.add_parser("build", help="ساخت کاتالوگ از inspection")

    p = sub.add_parser("permissions", help="نقش‌ها و مجوزها")
    psub = p.add_subparsers(dest="permissions_cmd", required=True)
    pm = psub.add_parser("map", help="ساخت ماتریس دسترسی")
    pm.add_argument("--runtime", action="store_true", help="ورود واقعی با هر نقش و بررسی API و لانچر")

    p = sub.add_parser("scenarios", help="سناریوها")
    ssub = p.add_subparsers(dest="scenarios_cmd", required=True)
    ssub.add_parser("generate", help="پیشنهاد سناریو برای قابلیت‌های پوشش‌داده‌نشده")
    ssub.add_parser("validate", help="اعتبارسنجی همه سناریوها")
    ssub.add_parser("list", help="فهرست سناریوها")

    p = sub.add_parser("run", help="اجرای سناریو")
    p.add_argument("scenario", nargs="+", help="شناسه یک یا چند سناریو")
    p.add_argument("--module", help="اجرای همه سناریوهای یک ماژول")
    p.add_argument("--all", action="store_true", help="اجرای همه سناریوها")
    p.add_argument("--run-id", help="شناسه اجرای دلخواه")
    p.add_argument("--keep-running", action="store_true", help="سرویس‌های اجراشده را بعد از پایان متوقف نکن")

    p = sub.add_parser("pipeline", help="اجرای کامل: run → annotate → content → voice → video → publish → quality → report")
    p.add_argument("scenario", nargs="?", help="شناسه سناریو")
    p.add_argument("--module", help="همه سناریوهای یک ماژول")
    p.add_argument("--all", action="store_true", help="همه سناریوها")
    p.add_argument("--run-id", help="شناسه اجرای دلخواه")

    for name in ("annotate",):
        p = sub.add_parser(name, help="ساخت تصاویر Annotated")
        p.add_argument("--run", default="latest")

    p = sub.add_parser("content", help="تولید محتوای فارسی")
    c = p.add_subparsers(dest="content_cmd", required=True)
    cb = c.add_parser("build")
    cb.add_argument("--run", default="latest")

    p = sub.add_parser("voice", help="تولید صدا و زیرنویس")
    v = p.add_subparsers(dest="voice_cmd", required=True)
    vb = v.add_parser("build")
    vb.add_argument("--run", default="latest")

    p = sub.add_parser("video", help="ساخت ویدئو")
    vd = p.add_subparsers(dest="video_cmd", required=True)
    vdb = vd.add_parser("build")
    vdb.add_argument("--run", default="latest")

    p = sub.add_parser("publish", help="تولید PDF و سایت HTML")
    p.add_argument("--run", default="latest")

    p = sub.add_parser("training-catalog", help="تولید فهرست و رسانه‌های مرکز آموزش داخل سامانه")
    p.add_argument("--run", default="latest")

    p = sub.add_parser("quality", help="کنترل کیفیت")
    q = p.add_subparsers(dest="quality_cmd", required=True)
    qc = q.add_parser("check")
    qc.add_argument("--run", default="latest")

    p = sub.add_parser("approve", help="ثبت تأیید انسانی برای یک اجرا")
    p.add_argument("--run", default="latest")
    p.add_argument("--reviewer", required=True)
    p.add_argument("--note", default="")

    p = sub.add_parser("report", help="گزارش اجرا")
    p.add_argument("target", nargs="?", default="latest")

    args = parser.parse_args(argv)
    cfg = load_config()

    if args.command == "doctor":
        from ..runtime import doctor

        report = doctor(cfg)
        write_json(cfg.catalog_dir / "doctor.json", report)
        _print(report)
        return 0 if report["ok"] else 1

    if args.command == "inspect":
        from ..inspector import run_inspection

        data = run_inspection(cfg)
        _log(f"inspection written to {cfg.catalog_dir / 'inspection.json'}")
        _print(
            {
                "git": data["git"],
                "routes": len(data["frontend"]["routes"]),
                "launcher_modules": len(data["frontend"]["launcher_modules"]),
                "backend_apps": len(data["backend"]["apps"]),
                "roles": [r["value"] for r in data["backend"]["roles"]],
                "e2e_tests": data["backend"]["e2e_tests"],
            }
        )
        return 0

    if args.command == "catalog":
        from ..catalog import build_catalog

        catalog = build_catalog(cfg)
        _print({"counts": catalog["counts"], "modules": [m["id"] for m in catalog["modules"]]})
        return 0

    if args.command == "permissions":
        from ..permissions import build_permission_map, probe_runtime
        from ..runtime import start_runtime

        runtime = None
        if args.runtime:
            handle = start_runtime(cfg, log=_log)
            try:
                runtime = probe_runtime(cfg, handle.frontend_url)
            finally:
                handle.stop()
        result = build_permission_map(cfg, runtime=runtime, log=_log)
        _print({"markdown": result["markdown"], "routes": len(result["route_matrix"]), "runtime_roles": len((runtime or {}).get("roles", []))})
        return 0

    if args.command == "scenarios":
        from ..scenarios import load_all, validate_all
        from ..scenarios.generator import generate_suggestions

        if args.scenarios_cmd == "validate":
            result = validate_all(cfg)
            _print(result)
            return 0 if result["valid"] else 1
        if args.scenarios_cmd == "generate":
            if not (cfg.catalog_dir / "catalog.json").is_file():
                from ..catalog import build_catalog

                build_catalog(cfg)
            result = generate_suggestions(cfg)
            _print({"scenarios": len(result["scenarios"]), "suggestions": len(result["suggestions"]), "file": str(cfg.catalog_dir / "scenario_suggestions.json")})
            return 0
        if args.scenarios_cmd == "list":
            _print([{"id": s.id, "title": s.title, "module": s.module, "roles": s.audience.roles} for s in load_all(cfg)])
            return 0

    if args.command == "run":
        return cmd_run(args, cfg)

    if args.command == "pipeline":
        return run_pipeline(args, cfg)

    if args.command == "annotate":
        from ..annotate import annotate_run

        _print(annotate_run(cfg, args.run, log=_log))
        return 0

    if args.command == "content":
        from ..content import build_content

        _print(build_content(cfg, args.run, log=_log))
        return 0

    if args.command == "voice":
        from ..tts import build_voice

        _print(build_voice(cfg, args.run, log=_log))
        return 0

    if args.command == "video":
        from ..video import build_videos

        _print(build_videos(cfg, args.run, log=_log))
        return 0

    if args.command == "publish":
        from ..publishers import build_pdf, build_site, build_training_catalog

        pdf = build_pdf(cfg, args.run, log=_log)
        site = build_site(cfg, args.run, log=_log)
        training = build_training_catalog(cfg, args.run, log=_log)
        _print({"pdf": pdf["pdfs"], "site": site["index"], "training": training["catalog"]})
        return 0

    if args.command == "training-catalog":
        from ..publishers import build_training_catalog

        _print(build_training_catalog(cfg, args.run, log=_log))
        return 0

    if args.command == "quality":
        from ..quality import run_quality_gate

        report = run_quality_gate(cfg, args.run, log=_log)
        _print(
            {
                "status": report["overall_status"],
                "publish_status": report["publish_status"],
                "checks_passed": report["checks_passed"],
                "checks_total": report["checks_total"],
                "failed_checks": report["failed_checks"],
                "report": str(resolve_run_dir(cfg.runs_dir, args.run) / "quality" / "report.json"),
            }
        )
        return 0 if report["overall_status"] == "passed" else 1

    if args.command == "approve":
        run_dir = resolve_run_dir(cfg.runs_dir, args.run)
        approval_dir = cfg.workspace / "approvals"
        approval_dir.mkdir(parents=True, exist_ok=True)
        data = {"approved": True, "reviewer": args.reviewer, "date": now_iso(), "note": args.note, "run_id": run_dir.name}
        write_json(approval_dir / f"{run_dir.name}.json", data)
        _log(f"approval recorded for {run_dir.name}; run 'autoguide quality check --run {run_dir.name}' again")
        _print(data)
        return 0

    if args.command == "report":
        from ..reporting import build_run_report

        _print(build_run_report(cfg, args.target))
        return 0

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
