"""Application Catalog: modules -> capabilities with evidence and lifecycle status."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

from ..config import Config
from ..util import read_json, write_json
from ..inspector import run_inspection

CAPABILITY_STATUSES = [
    "discovered",
    "permission_checked",
    "runtime_verified",
    "scenario_ready",
    "published",
    "blocked",
    "deprecated",
]

# Mapping of launcher module id -> Django app / frontend page prefix where evidence exists.
MODULE_BACKEND_APP = {
    "finance": "billing",
    "bi_dashboard": "dashboards",
    "crm": "crm",
    "office": "office",
    "orbit": "messaging",
    "settings": "accounts",
    "db_manager": "db_manager",
    "datasets": "datasets",
}

ROLE_LABEL_TO_KEY = {
    "Finance": "finance",
    "Sales": "sales",
    "Deputy": "deputy",
    "CEO": "ceo",
    "Admin": "admin",
    "Shareholder": "shareholder",
    "Chairman": "chairman",
}


def _load_or_run_inspection(cfg: Config) -> dict[str, Any]:
    path = cfg.catalog_dir / "inspection.json"
    if path.is_file():
        return read_json(path)
    return run_inspection(cfg)


def _existing_status(catalog_path: Path) -> dict[str, dict[str, Any]]:
    if not catalog_path.is_file():
        return {}
    try:
        old = read_json(catalog_path)
    except Exception:
        return {}
    return {c["id"]: c for c in old.get("capabilities", [])}


def build_catalog(cfg: Config) -> dict[str, Any]:
    inspection = _load_or_run_inspection(cfg)
    fe = inspection["frontend"]
    be = inspection["backend"]
    routes = fe["routes"]
    apps_by_name = {a["name"]: a for a in be["apps"]}
    roles = [ROLE_LABEL_TO_KEY.get(r["label"], r["value"]) for r in be["roles"]]
    role_labels = {ROLE_LABEL_TO_KEY.get(r["label"], r["value"]): r["label"] for r in be["roles"]}

    modules: list[dict[str, Any]] = []
    capabilities: list[dict[str, Any]] = []
    seen_modules: set[str] = set()

    def add_module(mid: str, label: str, source: str, enabled: bool) -> None:
        if mid in seen_modules:
            return
        seen_modules.add(mid)
        app_name = MODULE_BACKEND_APP.get(mid)
        app = apps_by_name.get(app_name) if app_name else None
        modules.append(
            {
                "id": mid,
                "label": label,
                "backend_app": app["name"] if app else None,
                "backend_evidence": {
                    "path": app["path"] if app else None,
                    "url_patterns": app["url_patterns"] if app else 0,
                    "models": app["models"] if app else [],
                }
                if app
                else None,
                "source": source,
                "enabled_by_default_for": ["admin"] if mid in ("settings", "db_manager") else roles,
                "runtime_verified": False,
            }
        )

    # 1) Routes with an explicit module guard or ERP module prefix -> capability per page.
    guard_to_module = {
        "FinanceRoute": "finance",
        "FinanceIssueRoute": "finance",
        "CRMRoute": "crm",
        "OfficeRoute": "office",
        "OperationalDocsRoute": "office",
        "ManagementRoute": "bi_dashboard",
        "BIRoute": "bi_dashboard",
        "OrbitRoute": "orbit",
        "SystemAdminRoute": "settings",
        "PrivateRoute": None,
    }
    for route in routes:
        path = route["path"]
        component = route["component"]
        guard = route["guard"]
        module_id = guard_to_module.get(guard or "", None)
        if module_id is None and path.startswith("erp/"):
            module_id = path.split("/")[1]
        if module_id is None:
            continue
        if module_id not in {m["id"] for m in modules}:
            label = next((lm["label"] for lm in fe["launcher_modules"] if lm["id"] == module_id), module_id)
            add_module(module_id, label, "frontend/src/App.tsx", module_id != "settings")
        capabilities.append(
            {
                "id": f"{module_id}.page.{component}",
                "name_fa": next((lm["label"] for lm in fe["launcher_modules"] if lm["id"] == module_id), module_id),
                "name_technical": component,
                "module": module_id,
                "route": f"/{path}" if not path.startswith("/") else path,
                "page_file": route["page_file"],
                "guard": guard,
                "operations": ["view"],
                "allowed_roles": roles,
                "prerequisites": [f"module_enabled:{module_id}", "authenticated"],
                "enabled": True,
                "source": ["frontend/src/App.tsx"],
                "status": "discovered",
                "runtime_verified": False,
                "scenarios": [],
            }
        )
        # Record for module pages in the catalog.
        modules[-1] if False else None

    # 2) Launcher modules that exist as cards.
    for lm in fe["launcher_modules"]:
        add_module(lm["id"], lm["label"], "frontend/src/pages/LauncherPage.tsx", lm["delivered"])
        capabilities.append(
            {
                "id": f"launcher.card.{lm['id']}",
                "name_fa": lm["label"],
                "name_technical": lm["key"],
                "module": lm["id"],
                "route": lm["route"],
                "page_file": "frontend/src/pages/LauncherPage.tsx",
                "guard": "PrivateRoute",
                "operations": ["view", "open_module"],
                "allowed_roles": roles,
                "prerequisites": ["authenticated", f"module_accessible:{lm['id']}"],
                "enabled": lm["delivered"],
                "source": ["frontend/src/pages/LauncherPage.tsx"],
                "status": "discovered",
                "runtime_verified": False,
                "scenarios": [],
            }
        )

    # 3) Authentication capability.
    capabilities.append(
        {
            "id": "authentication.login",
            "name_fa": "ورود به سامانه",
            "name_technical": "login",
            "module": "authentication",
            "route": "/login",
            "page_file": fe["login_page"],
            "guard": None,
            "operations": ["view", "submit"],
            "allowed_roles": roles,
            "prerequisites": ["account_exists"],
            "enabled": True,
            "source": [fe["login_page"], "backend/apps/accounts/views.py"],
            "status": "discovered",
            "runtime_verified": False,
            "scenarios": [],
        }
    )
    capabilities.append(
        {
            "id": "launcher.home",
            "name_fa": "لانچر سامانه",
            "name_technical": "launcher",
            "module": "launcher",
            "route": "/",
            "page_file": fe["launcher_page"],
            "guard": "PrivateRoute",
            "operations": ["view", "search", "filter", "open_module"],
            "allowed_roles": roles,
            "prerequisites": ["authenticated"],
            "enabled": True,
            "source": [fe["launcher_page"], "backend/apps/accounts/serializers.py"],
            "status": "discovered",
            "runtime_verified": False,
            "scenarios": [],
        }
    )

    # Attach scenarios that exist to capabilities.
    from ..scenarios.registry import load_all

    scenario_map = {}
    for s in load_all(cfg):
        scenario_map.setdefault(s.id, s)
    for cap in capabilities:
        for sid in (
            "authentication.login",
            "launcher.view-launcher",
            "launcher.search-module",
            "launcher.open-office",
            "launcher.role-sales-access",
            "launcher.role-admin-settings",
        ):
            if sid in scenario_map:
                if sid == cap["id"] or (sid.startswith("launcher.") and cap["id"] == "launcher.home"):
                    cap["scenarios"].append(sid)

    # Preserve runtime-verified / published status from previous catalog entries.
    old = _existing_status(cfg.catalog_dir / "catalog.json")
    for cap in capabilities:
        prev = old.get(cap["id"])
        if prev and prev.get("runtime_verified"):
            cap["runtime_verified"] = True
            for key in ("status", "run_id", "verified_at"):
                if key in prev:
                    cap[key] = prev[key]

    modules.sort(key=lambda m: m["id"])
    catalog = {
        "generated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "git": inspection["git"],
        "system_name": cfg.project["project"]["name"],
        "roles": [{"key": r, "label": role_labels.get(r, r)} for r in roles],
        "modules": modules,
        "capabilities": capabilities,
        "counts": {
            "modules": len(modules),
            "capabilities": len(capabilities),
            "routes": len(routes),
            "backend_apps": len(be["apps"]),
        },
        "status_legend": CAPABILITY_STATUSES,
    }
    write_json(cfg.catalog_dir / "catalog.json", catalog)
    return catalog
