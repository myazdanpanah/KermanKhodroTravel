"""Role & Permission Mapper: static analysis + runtime verification."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ..config import Config
from ..util import now_iso, read_json, write_json

# Guards are read from frontend/src/App.tsx; allowed roles below are derived from the
# guard body expressions found by the inspector (see permissions.json "evidence").
GUARD_ROLE_RULES: dict[str, list[str] | str] = {
    "PrivateRoute": "all_authenticated",
    "OfficeRoute": "module_members",
    "OperationalDocsRoute": ["admin", "ceo"],
    "BIRoute": "module_members",
    "OrbitRoute": "module_members",
    "CRMRoute": ["admin", "ceo", "sales"],
    "FinanceRoute": ["admin", "ceo", "finance"],
    "FinanceIssueRoute": ["admin", "ceo"],
    "ManagementRoute": ["admin", "ceo"],
    "SystemAdminRoute": ["admin"],
}


def _load_inspection(cfg: Config) -> dict[str, Any]:
    p = cfg.catalog_dir / "inspection.json"
    return read_json(p) if p.is_file() else {}


def static_matrix(cfg: Config) -> dict[str, Any]:
    inspection = _load_inspection(cfg)
    fe = inspection.get("frontend", {})
    be = inspection.get("backend", {})
    roles = [r["value"] for r in be.get("roles", [])] or list(cfg.fixture.get("roles", {}).keys())
    routes = fe.get("routes", [])
    capabilities = []
    for route in routes:
        guard = route.get("guard")
        rule = GUARD_ROLE_RULES.get(guard or "", "all_authenticated")
        if rule == "all_authenticated":
            allowed = roles
        elif rule == "module_members":
            allowed = roles
        else:
            allowed = list(rule)
        capabilities.append(
            {
                "route": "/" + route["path"] if not route["path"].startswith("/") else route["path"],
                "component": route["component"],
                "guard": guard,
                "allowed_roles": allowed,
                "rule": rule,
                "page_file": route.get("page_file"),
                "view": "allowed" if allowed else "denied",
                "create": "runtime_check_required",
                "edit": "runtime_check_required",
                "delete": "runtime_check_required",
                "approve": "runtime_check_required",
                "special": "runtime_check_required",
                "source": ["frontend/src/App.tsx"],
                "evidence": fe.get("guards", {}).get(guard or "", ""),
            }
        )
    return {
        "generated_at": now_iso(),
        "roles": [{"key": r, "label": cfg.role_label(r)} for r in roles],
        "guard_rules": GUARD_ROLE_RULES,
        "backend_permission_classes": be.get("permission_classes", []),
        "backend_note": "دسترسی واقعی API باید با همان کاربر آزمایشی بررسی شود؛ مخفی بودن دکمه اثبات محدودیت نیست.",
        "route_matrix": capabilities,
        "seed_commands": be.get("seed_commands", []),
        "custom_roles_in_db": None,
    }


def probe_runtime(cfg: Config, base_url: str) -> dict[str, Any]:
    """Log in as every fixture user, read real accessible modules and launcher cards."""
    from playwright.sync_api import sync_playwright

    bc = cfg.capture["browser"]
    password = cfg.fixture_password()
    results: list[dict[str, Any]] = []
    with sync_playwright() as p:
        kwargs: dict[str, Any] = {"headless": True}
        if bc.get("channel"):
            kwargs["channel"] = bc["channel"]
        browser = p.chromium.launch(**kwargs)
        for role in cfg.fixture.get("roles", {}):
            username = cfg.fixture_username(role)
            context = browser.new_context(viewport=bc["viewport"], locale=bc.get("locale", "fa-IR"))
            page = context.new_page()
            entry: dict[str, Any] = {"role": role, "username": username, "login_ok": False}
            try:
                page.goto(base_url + "/login", wait_until="domcontentloaded", timeout=60000)
                page.locator("#username").fill(username)
                page.locator("#password").fill(password)
                page.get_by_role("button", name="ورود", exact=True).click()
                # 2FA is mandatory: enter the current TOTP code from the test secret.
                from ..totp import next_code

                page.locator("#totp-code").wait_for(state="visible", timeout=15000)
                page.locator("#totp-code").fill(next_code(cfg.fixture_totp_secret(), username))
                page.get_by_role("button", name="تأیید کد", exact=True).click()
                page.wait_for_url(lambda url: "/login" not in url, timeout=20000)
                entry["landing_url"] = page.url
                # Login may redirect to another screen (for example setup-2fa);
                # open the launcher explicitly to read its cards.
                page.goto(base_url + "/", wait_until="domcontentloaded", timeout=20000)
                page.wait_for_load_state("networkidle", timeout=20000)
                page.wait_for_selector("article h3", timeout=15000)
                page.wait_for_timeout(400)
                entry["login_ok"] = True
                token = page.evaluate(
                    "() => { const raw = localStorage.getItem('nexivo-auth'); return raw ? JSON.parse(raw)?.state?.token ?? null : null; }"
                )
                headers = {"Authorization": f"Bearer {token}"} if token else {}
                modules_resp = context.request.get(base_url + "/api/v1/auth/user-modules/", headers=headers)
                entry["api_status"] = modules_resp.status
                modules = modules_resp.json() if modules_resp.ok else []
                entry["accessible_modules"] = [m.get("id") for m in modules] if isinstance(modules, list) else []
                cards = page.locator("article h3").all_inner_texts()
                entry["visible_cards"] = [c.strip() for c in cards if c.strip()]
                shortcuts = page.locator("article button").all_inner_texts()
                entry["visible_shortcuts"] = sorted({s.strip() for s in shortcuts if s.strip()})
            except Exception as exc:
                entry["error"] = str(exc)[:400]
            results.append(entry)
            context.close()
        browser.close()
    return {"generated_at": now_iso(), "base_url": base_url, "roles": results}


def build_permission_map(cfg: Config, runtime: dict[str, Any] | None = None, log=None) -> dict[str, Any]:
    log = log or (lambda msg: None)
    static = static_matrix(cfg)
    runtime_path = cfg.catalog_dir / "permissions_runtime.json"
    if runtime:
        write_json(runtime_path, runtime)
    elif runtime_path.is_file():
        runtime = read_json(runtime_path)
    static["runtime"] = runtime or {"roles": [], "note": "هنوز بررسی Runtime انجام نشده است."}

    # Markdown report
    lines = ["# مدل نقش و سطح دسترسی", "", f"تاریخ تولید: {now_iso()}", ""]
    lines += ["## قواعد Guard در Frontend", "", "| Guard | قواعد نقش |", "|---|---|"]
    for guard, rule in GUARD_ROLE_RULES.items():
        lines.append(f"| `{guard}` | {rule} |")
    lines += ["", "## ماتریس مسیرها (تحلیل سورس)", "", "| مسیر | کامپوننت | Guard | نقش‌های مجاز |", "|---|---|---|---|"]
    for row in static["route_matrix"]:
        allowed = ", ".join(row["allowed_roles"]) if isinstance(row["allowed_roles"], list) else row["allowed_roles"]
        lines.append(f"| `{row['route']}` | {row['component']} | {row['guard'] or '-'} | {allowed} |")
    if runtime and runtime.get("roles"):
        lines += ["", "## بررسی Runtime (ورود واقعی هر نقش)", "", "| نقش | ورود | ماژول‌های قابل دسترسی (API) | کارت‌های قابل مشاهده در لانچر |", "|---|---|---|---|"]
        for r in runtime["roles"]:
            lines.append(
                f"| {cfg.role_label(r['role'])} | {'موفق' if r.get('login_ok') else 'ناموفق'} | "
                f"{', '.join(r.get('accessible_modules', [])) or '-'} | {', '.join(r.get('visible_cards', [])) or '-'} |"
            )
    lines += ["", "## قواعد", "",
              "- مخفی بودن دکمه در Frontend به‌تنهایی اثبات محدودیت دسترسی نیست؛ API با همان کاربر آزمایشی بررسی می‌شود.",
              "- سناریوهای مدیر سیستم از راهنمای کاربران عادی جدا هستند.",
              "- نقش‌های سفارشی و دسترسی‌های ترکیبی در Runtime کشف می‌شوند.",
              ""]
    md_path = cfg.catalog_dir / "ROLE_PERMISSION_MODEL.md"
    md_path.write_text("\n".join(lines), encoding="utf-8")
    static["markdown"] = str(md_path)
    write_json(cfg.catalog_dir / "permissions.json", static)
    log(f"permission map written: {md_path}")
    return static
