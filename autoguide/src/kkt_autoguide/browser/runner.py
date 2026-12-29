"""Playwright Runner: executes a validated scenario, captures raw facts.

Facts written per scenario (under run_dir/scenarios/<scenario_id>/):
- facts.json: step results, highlight rects, timings, assertions, UI text
- raw/*.raw.png: untouched viewport screenshots
- video/raw.webm: untouched Playwright video
- trace.zip on failure only
"""

from __future__ import annotations

import re
import shutil
import time
import traceback
from datetime import datetime
from pathlib import Path
from typing import Any

from ..config import Config
from ..scenarios import Scenario, Step, Target, Verify
from ..util import now_iso, write_json


class StepFailure(Exception):
    pass


def resolve_target(page, target: Target):
    kwargs: dict[str, Any] = {}
    if target.exact is not None:
        kwargs["exact"] = target.exact
    if target.testid:
        return page.get_by_test_id(target.testid)
    if target.css:
        return page.locator(target.css)
    if target.placeholder:
        return page.get_by_placeholder(target.placeholder, **kwargs)
    if target.label:
        return page.get_by_label(target.label, **kwargs)
    if target.role:
        return page.get_by_role(target.role, name=target.name, **kwargs)
    if target.text:
        return page.get_by_text(target.text, **kwargs)
    raise ValueError(f"unresolvable target: {target}")


def _visible_one(locator, timeout_ms: int = 15000):
    locator.first.wait_for(state="visible", timeout=timeout_ms)
    return locator.first


def _move_mouse_smoothly(page, x: float, y: float, steps: int = 12) -> None:
    page.mouse.move(x, y, steps=steps)
    page.wait_for_timeout(60)


def _resolve_value(cfg: Config, scenario: Scenario, step: Step, role: str) -> str:
    if step.value is not None:
        return step.value
    ref = step.value_ref or ""
    # A guide may switch user mid-flow: "credentials.totp:sales" uses the
    # fixture user of that role instead of the scenario actor.
    effective_role = role
    if ":" in ref:
        ref, _, role_override = ref.partition(":")
        if role_override.strip():
            effective_role = role_override.strip()
    if ref == "credentials.username":
        return cfg.fixture_username(effective_role)
    if ref == "credentials.password":
        return cfg.fixture_password()
    if ref == "credentials.totp":
        from ..totp import next_code

        return next_code(cfg.fixture_totp_secret(), cfg.fixture_username(effective_role))
    if ref == "fixture.company":
        return cfg.fixture["company_name"]
    raise StepFailure(f"unknown value_ref: {ref}")


def _check_verify(page, verify: Verify | None, role: str, cfg: Config) -> list[dict[str, Any]]:
    if not verify:
        return []
    results: list[dict[str, Any]] = []
    timeout = 15000
    if verify.visible:
        loc = resolve_target(page, verify.visible)
        try:
            loc.first.wait_for(state="visible", timeout=timeout)
            results.append({"kind": "visible", "target": verify.visible.describe(), "ok": True})
        except Exception as exc:
            results.append({"kind": "visible", "target": verify.visible.describe(), "ok": False, "error": str(exc)[:300]})
    if verify.hidden:
        loc = resolve_target(page, verify.hidden)
        try:
            loc.first.wait_for(state="hidden", timeout=timeout)
            results.append({"kind": "hidden", "target": verify.hidden.describe(), "ok": True})
        except Exception as exc:
            results.append({"kind": "hidden", "target": verify.hidden.describe(), "ok": False, "error": str(exc)[:300]})
    if verify.url_pattern:
        try:
            page.wait_for_url(re.compile(verify.url_pattern), timeout=timeout)
            results.append({"kind": "url_pattern", "value": verify.url_pattern, "ok": True, "url": page.url})
        except Exception as exc:
            results.append({"kind": "url_pattern", "value": verify.url_pattern, "ok": False, "url": page.url, "error": str(exc)[:300]})
    if verify.url_not_pattern:
        try:
            page.wait_for_url(lambda url: re.search(verify.url_not_pattern, url) is None, timeout=timeout)
            results.append({"kind": "url_not_pattern", "value": verify.url_not_pattern, "ok": True, "url": page.url})
        except Exception as exc:
            results.append({"kind": "url_not_pattern", "value": verify.url_not_pattern, "ok": False, "url": page.url, "error": str(exc)[:300]})
    return results


def _element_text(locator) -> str | None:
    try:
        text = locator.first.inner_text(timeout=1500).strip()
        return " ".join(text.split())[:200] or None
    except Exception:
        return None


def _element_rect(locator) -> dict[str, float] | None:
    try:
        box = locator.first.bounding_box(timeout=1500)
        if not box:
            return None
        return {k: round(float(v), 1) for k, v in box.items()}
    except Exception:
        return None


def execute_scenario(page, cfg: Config, scenario: Scenario, scenario_dir: Path, role: str) -> dict[str, Any]:
    """Run all steps of a scenario on an open page. Returns facts dict."""
    raw_dir = scenario_dir / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    base_url = cfg.runtime["frontend"]["url"]
    settle_ms = int(cfg.capture["capture"].get("step_settle_ms", 700))
    pause_s = float(cfg.capture["capture"].get("step_pause_seconds", 2.0))
    capture_cfg = cfg.capture["capture"]
    expect_timeout = 15000

    t0 = time.monotonic()
    steps_facts: list[dict[str, Any]] = []
    console_errors: list[str] = []
    page.on("pageerror", lambda err: console_errors.append(str(err)[:300]))
    page.on("console", lambda msg: console_errors.append(msg.text[:300]) if msg.type == "error" else None)

    for index, step in enumerate(scenario.steps, start=1):
        step_start = time.monotonic() - t0
        fact: dict[str, Any] = {
            "index": index,
            "id": step.id,
            "action": step.action,
            "narration": step.narration or "",
            "status": "pending",
            "start_seconds": round(step_start, 2),
            "assertions": [],
            "rect": None,
            "ui_text": None,
            "screenshot_raw": None,
        }
        # For a click, the screenshot shows the page BEFORE the click (with the
        # control highlighted), not the page that opens after the click.
        pre_capture = (
            step.action == "click"
            and step.capture.screenshot
            and bool(capture_cfg.get("screenshot_on_step", True))
            and bool(capture_cfg.get("screenshot_before_click", True))
        )
        try:
            locator = None
            if step.target is not None:
                locator = resolve_target(page, step.target)

            if step.action == "navigate":
                target_url = step.value or ""
                if not target_url.startswith("http"):
                    target_url = base_url + (target_url if target_url.startswith("/") else "/" + target_url)
                page.goto(target_url, wait_until="domcontentloaded", timeout=60000)
                page.wait_for_timeout(300)
                fact["ui_text"] = page.title()
            elif step.action == "click":
                el = _visible_one(locator, expect_timeout)
                fact["ui_text"] = _element_text(el)
                fact["rect"] = _element_rect(el)
                if fact["rect"]:
                    _move_mouse_smoothly(page, fact["rect"]["x"] + fact["rect"]["width"] / 2, fact["rect"]["y"] + fact["rect"]["height"] / 2)
                else:
                    _move_mouse_smoothly(page, cfg.capture["browser"]["viewport"]["width"] * 0.82, cfg.capture["browser"]["viewport"]["height"] * 0.83)
                if pre_capture:
                    page.wait_for_timeout(settle_ms)
                    shot = raw_dir / f"{index:02d}-{step.id}.raw.png"
                    page.screenshot(path=str(shot), full_page=False)
                    fact["screenshot_raw"] = str(shot.relative_to(scenario_dir)).replace("\\", "/")
                    # Hold on this screen during the narration pause, then click.
                    page.wait_for_timeout(int(pause_s * 1000))
                el.click(timeout=expect_timeout)
                page.wait_for_timeout(350)
            elif step.action == "fill":
                el = _visible_one(locator, expect_timeout)
                value = _resolve_value(cfg, scenario, step, role)
                fact["ui_text"] = _element_text(el) or (step.target.label if step.target else None)
                fact["rect"] = _element_rect(el)
                if fact["rect"]:
                    _move_mouse_smoothly(page, fact["rect"]["x"] + fact["rect"]["width"] / 2, fact["rect"]["y"] + fact["rect"]["height"] / 2)
                el.click(timeout=expect_timeout)
                el.fill(value, timeout=expect_timeout)
                page.wait_for_timeout(150)
            elif step.action == "upload":
                from ..scenarios.registry import scenarios_dir

                raw_path = Path(step.value or "")
                file_path = raw_path if raw_path.is_absolute() else (scenarios_dir(cfg) / raw_path)
                if not file_path.is_file():
                    raise StepFailure(f"upload file not found: {file_path}")
                el = locator.first
                el.set_input_files(str(file_path), timeout=expect_timeout)
                fact["ui_text"] = file_path.name
                page.wait_for_timeout(600)
            elif step.action == "select":
                el = _visible_one(locator, expect_timeout)
                value = _resolve_value(cfg, scenario, step, role)
                fact["ui_text"] = _element_text(el)
                fact["rect"] = _element_rect(el)
                picked = False
                try:
                    el.select_option(value=value, timeout=expect_timeout)
                    picked = True
                except Exception:
                    pass
                if not picked:
                    # Native <select> values are database ids; guides name the visible option text instead.
                    options = el.locator("option")
                    for option_index in range(options.count()):
                        if value in (options.nth(option_index).inner_text() or ""):
                            el.select_option(index=option_index, timeout=expect_timeout)
                            picked = True
                            break
                if not picked:
                    raise StepFailure(f"select option not found: {value}")
            elif step.action == "press":
                el = _visible_one(locator, expect_timeout)
                el.press(step.value or "Enter", timeout=expect_timeout)
                page.wait_for_timeout(200)
            elif step.action == "expect":
                el = _visible_one(locator, expect_timeout)
                fact["ui_text"] = _element_text(el)
                fact["rect"] = _element_rect(el)
            elif step.action == "wait":
                page.wait_for_timeout(step.wait_ms or 500)
            elif step.action == "scroll":
                if locator is not None:
                    el = _visible_one(locator, expect_timeout)
                    el.evaluate(
                        "node => node.scrollIntoView({ behavior: 'smooth', block: 'center' })"
                    )
                    page.wait_for_timeout(900)
                    fact["ui_text"] = _element_text(el)
                    fact["rect"] = _element_rect(el)
                else:
                    amount = str(step.value or "down").strip()
                    viewport_h = int(cfg.capture["browser"]["viewport"]["height"])
                    if amount == "down":
                        dy = int(viewport_h * 0.65)
                    elif amount == "up":
                        dy = -int(viewport_h * 0.65)
                    else:
                        dy = int(float(amount))
                    page.evaluate(
                        "(dy) => window.scrollBy({ top: dy, behavior: 'smooth' })", dy
                    )
                    page.wait_for_timeout(900)

            fact["assertions"] = _check_verify(page, step.verify, role, cfg)
            if any(not a["ok"] for a in fact["assertions"]):
                bad = [a for a in fact["assertions"] if not a["ok"]]
                raise StepFailure("; ".join(f"{a['kind']} {a.get('target') or a.get('value')} failed" for a in bad))

            if not pre_capture:
                page.wait_for_timeout(settle_ms)
                shot = raw_dir / f"{index:02d}-{step.id}.raw.png"
                page.screenshot(path=str(shot), full_page=False)
                fact["screenshot_raw"] = str(shot.relative_to(scenario_dir)).replace("\\", "/")
            fact["status"] = "passed"
        except Exception as exc:
            fact["status"] = "failed"
            fact["error"] = str(exc)[:500]
            try:
                shot = raw_dir / f"{index:02d}-{step.id}.raw.png"
                page.screenshot(path=str(shot), full_page=False)
                fact["screenshot_raw"] = str(shot.relative_to(scenario_dir)).replace("\\", "/")
            except Exception:
                pass
        end_seconds = time.monotonic() - t0
        # Keep a visible pause for video pacing, even on failure (short).
        # Click steps already paused on the pre-click screen.
        if fact["status"] == "passed" and not pre_capture:
            page.wait_for_timeout(int(pause_s * 1000))
        fact["end_seconds"] = round(end_seconds, 2)
        steps_facts.append(fact)
        if fact["status"] == "failed":
            break
        # optional extra wait (explicit step wait is separate from pacing)
        if step.wait_ms and step.action != "wait":
            page.wait_for_timeout(step.wait_ms)

    facts = {
        "scenario_id": scenario.id,
        "role": role,
        "username": cfg.fixture_username(role),
        "started_at": now_iso(),
        "duration_seconds": round(time.monotonic() - t0, 2),
        "status": "passed" if all(s["status"] == "passed" for s in steps_facts) and len(steps_facts) == len(scenario.steps) else "failed",
        "steps": steps_facts,
        "console_errors": console_errors,
    }
    return facts


def _setup_login_state(browser, cfg: Config, role: str, base_url: str) -> dict[str, Any]:
    """Log in silently in a throwaway context and return the storage state.

    The recorded context starts already signed in, so module guides begin at the
    launcher and do not repeat the login lesson.
    """
    from ..totp import next_code

    bc = cfg.capture["browser"]
    username = cfg.fixture_username(role)
    context = browser.new_context(viewport=bc["viewport"], locale=bc.get("locale", "fa-IR"))
    try:
        page = context.new_page()
        page.goto(base_url + "/login", wait_until="domcontentloaded", timeout=60000)
        page.locator("#username").fill(username)
        page.locator("#password").fill(cfg.fixture_password())
        page.get_by_role("button", name="ورود", exact=True).click()
        page.locator("#totp-code").wait_for(state="visible", timeout=15000)
        page.locator("#totp-code").fill(next_code(cfg.fixture_totp_secret(), username))
        page.get_by_role("button", name="تأیید کد", exact=True).click()
        page.wait_for_url(
            lambda url: "/login" not in url,
            wait_until="domcontentloaded",
            timeout=30000,
        )
        return context.storage_state()
    finally:
        context.close()


def run_scenarios(cfg: Config, scenarios: list[Scenario], run_id: str | None = None, log=None) -> dict[str, Any]:
    """Execute scenarios in isolated browser contexts (sequential, workers=1)."""
    from playwright.sync_api import sync_playwright

    log = log or (lambda msg: None)
    run_id = run_id or datetime.now().strftime("run-%Y%m%d-%H%M%S")
    run_dir = cfg.runs_dir / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    base_url = cfg.runtime["frontend"]["url"]

    browser_cfg = cfg.capture["browser"]
    capture_cfg = cfg.capture["capture"]
    viewport = browser_cfg["viewport"]
    cursor_js = (Path(__file__).with_name("cursor.js")).read_text(encoding="utf-8")

    run_meta: dict[str, Any] = {
        "run_id": run_id,
        "started_at": now_iso(),
        "status": "running",
        "git": None,
        "scenarios": [],
        "workspace_isolated": True,
        "fixture_company": cfg.fixture["company_name"],
    }
    try:
        import subprocess
        run_meta["git"] = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=cfg.repo_root, text=True).strip()
    except Exception:
        pass

    with sync_playwright() as p:
        launch_kwargs: dict[str, Any] = {"headless": bool(browser_cfg.get("headless", True))}
        if browser_cfg.get("channel"):
            launch_kwargs["channel"] = browser_cfg["channel"]
        browser = p.chromium.launch(**launch_kwargs)
        for scenario in scenarios:
            role = scenario.actor_role or scenario.audience.roles[0]
            scenario_dir = run_dir / "scenarios" / scenario.id
            raw_video_dir = scenario_dir / "video"
            scenario_dir.mkdir(parents=True, exist_ok=True)
            raw_video_dir.mkdir(parents=True, exist_ok=True)
            log(f"scenario {scenario.id} (role={role})")
            storage_state = None
            if scenario.setup.login:
                log(f"setup login for {scenario.id} (role={role})")
                storage_state = _setup_login_state(browser, cfg, role, base_url)
            context = browser.new_context(
                viewport=viewport,
                locale=browser_cfg.get("locale", "fa-IR"),
                device_scale_factor=browser_cfg.get("device_scale_factor", 1),
                color_scheme=browser_cfg.get("color_scheme", "light"),
                storage_state=storage_state,
                record_video_dir=str(raw_video_dir),
                record_video_size=capture_cfg["video_size"],
            )
            context.add_init_script(cursor_js)
            context.tracing.start(screenshots=True, snapshots=True)
            page = context.new_page()
            page.set_default_timeout(15000)
            facts: dict[str, Any]
            try:
                facts = execute_scenario(page, cfg, scenario, scenario_dir, role)
            except Exception:
                facts = {
                    "scenario_id": scenario.id,
                    "role": role,
                    "username": cfg.fixture_username(role),
                    "status": "failed",
                    "steps": [],
                    "error": traceback.format_exc()[-1500:],
                }

            video_path = None
            try:
                video_path = page.video.path()
            except Exception:
                pass
            if facts["status"] == "failed":
                try:
                    context.tracing.stop(path=str(scenario_dir / "trace.zip"))
                except Exception:
                    pass
            else:
                try:
                    context.tracing.stop()
                except Exception:
                    pass
            context.close()
            if video_path and Path(video_path).is_file():
                final_video = scenario_dir / "video" / "raw.webm"
                if Path(video_path).resolve() != final_video.resolve():
                    shutil.move(video_path, final_video)
                facts["raw_video"] = "video/raw.webm"
            else:
                facts["raw_video"] = None

            facts["title"] = scenario.title
            facts["module"] = scenario.module
            facts["roles"] = scenario.audience.roles
            facts["expected_result"] = scenario.expected_result
            facts["finished_at"] = now_iso()
            write_json(scenario_dir / "facts.json", facts)
            run_meta["scenarios"].append(
                {
                    "id": scenario.id,
                    "title": scenario.title,
                    "module": scenario.module,
                    "role": role,
                    "roles": scenario.audience.roles,
                    "status": facts["status"],
                    "steps_total": len(scenario.steps),
                    "steps_passed": sum(1 for s in facts["steps"] if s["status"] == "passed"),
                    "duration_seconds": facts.get("duration_seconds"),
                }
            )
        browser.close()

    all_ok = all(s["status"] == "passed" for s in run_meta["scenarios"]) and bool(run_meta["scenarios"])
    run_meta["status"] = "passed" if all_ok else "failed"
    run_meta["finished_at"] = now_iso()
    write_json(run_dir / "run.json", run_meta)
    return run_meta
