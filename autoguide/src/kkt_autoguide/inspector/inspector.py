"""Repository Inspector: read the target repository and extract verifiable facts.

Sources combined (never a single source):
- frontend route definitions (App.tsx), lazy page imports
- frontend launcher definitions (LauncherPage.tsx)
- backend Django apps, url modules, permission classes
- user role model and role-based module logic
- seed commands, tests, docs
"""

from __future__ import annotations

import re
import subprocess
from pathlib import Path
from typing import Any

from ..config import Config
from ..util import now_iso, write_json


def _read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _git_commit(repo: Path) -> dict[str, str]:
    def run(args: list[str]) -> str:
        try:
            return subprocess.check_output(args, cwd=repo, text=True, stderr=subprocess.DEVNULL).strip()
        except Exception:
            return ""

    return {"commit": run(["git", "rev-parse", "HEAD"]), "branch": run(["git", "rev-parse", "--abbrev-ref", "HEAD"])}


ROUTE_RE = re.compile(r"<Route\s+path=\"([^\"]+)\"\s+element=\{(.+?)\}\s*/>")
LAZY_RE = re.compile(r"const\s+(\w+)\s*=\s*lazy\(\(\)\s*=>\s*import\('([^']+)'\)\)")
IMPORT_RE = re.compile(r"import\s+(\w+)\s+from\s+'([^']+)'")


def _parse_frontend(cfg: Config) -> dict[str, Any]:
    src = cfg.repo_root / "frontend" / "src"
    app = _read(src / "App.tsx")

    lazy_map = {m.group(1): m.group(2) for m in LAZY_RE.finditer(app)}
    import_map = {m.group(1): m.group(2) for m in IMPORT_RE.finditer(app)}
    components = {**import_map, **lazy_map}

    def page_file(component: str) -> str | None:
        rel = components.get(component)
        if not rel:
            return None
        base = (src / rel).resolve()
        for candidate in (base, base.with_suffix(".tsx"), base.with_suffix(".ts")):
            if candidate.is_file():
                try:
                    return str(candidate.relative_to(cfg.repo_root)).replace("\\", "/")
                except ValueError:
                    return str(candidate)
        return rel

    routes: list[dict[str, Any]] = []
    for m in ROUTE_RE.finditer(app):
        path, element = m.group(1), m.group(2).strip()
        guard = None
        inner = element
        gm = re.match(r"<(\w+)>\s*<(\w+)", element)
        if gm:
            guard, inner = gm.group(1), gm.group(2)
        comp_m = re.search(r"<(\w+)", inner)
        comp = comp_m.group(1) if comp_m else inner.lstrip("<").split()[0].split("/")[0]
        routes.append(
            {
                "path": path,
                "component": comp,
                "guard": guard,
                "page_file": page_file(comp),
                "source": "frontend/src/App.tsx",
            }
        )

    guards: dict[str, str] = {}
    for gm in re.finditer(r"function\s+(\w+Route)\s*\([^)]*\)\s*\{(.*?)\n\}", app, re.S):
        guards[gm.group(1)] = " ".join(gm.group(2).split())[:600]

    launcher_src = _read(src / "pages" / "LauncherPage.tsx")
    delivered_m = re.search(r"DELIVERED_MODULES\s*=\s*new Set\(\[([^\]]+)\]\)", launcher_src)
    delivered = re.findall(r"'([^']+)'", delivered_m.group(1)) if delivered_m else []

    launcher_modules: list[dict[str, Any]] = []
    defs_block = launcher_src.split("const MODULE_DEFINITIONS", 1)[-1].split("\n}\n", 1)[0]
    for dm in re.finditer(
        r"(\w+):\s*\{\s*id:\s*'([^']+)',\s*label:\s*'([^']+)',\s*sublabel:\s*'([^']*)',.*?route:\s*'([^']+)'",
        defs_block,
        re.S,
    ):
        launcher_modules.append(
            {
                "key": dm.group(1),
                "id": dm.group(2),
                "label": dm.group(3),
                "sublabel": dm.group(4),
                "route": dm.group(5),
                "delivered": dm.group(1) in delivered,
                "source": "frontend/src/pages/LauncherPage.tsx",
            }
        )

    role_filters = []
    for pat, label in [
        (r"canViewFinance\s*=\s*(.+)", "finance"),
        (r"canAccessCrm\s*=\s*(.+)", "crm"),
        (r"const isSysAdmin\s*=\s*(.+)", "admin"),
    ]:
        m = re.search(pat, launcher_src)
        if m:
            role_filters.append({"scope": label, "expression": m.group(1).strip(), "source": "LauncherPage.tsx"})

    pages = sorted(
        str(p.relative_to(cfg.repo_root)).replace("\\", "/") for p in src.rglob("*.tsx")
    )
    return {
        "routes": routes,
        "guards": guards,
        "launcher_modules": launcher_modules,
        "delivered_modules": delivered,
        "launcher_role_filters": role_filters,
        "page_count": len(pages),
        "login_page": "frontend/src/pages/LoginPage.tsx",
        "launcher_page": "frontend/src/pages/LauncherPage.tsx",
    }


def _parse_backend(cfg: Config) -> dict[str, Any]:
    backend = cfg.repo_root / "backend"
    apps_dir = backend / "apps"
    apps: list[dict[str, Any]] = []
    if apps_dir.is_dir():
        for app_dir in sorted(p for p in apps_dir.iterdir() if p.is_dir() and (p / "__init__.py").is_file()):
            urls_file = app_dir / "urls.py"
            url_count = 0
            url_prefixes: list[str] = []
            if urls_file.is_file():
                text = _read(urls_file)
                url_count = len(re.findall(r"\bpath\(", text))
                url_prefixes = re.findall(r"path\(\s*[\"']([^\"']*)[\"']", text)[:20]
            models_file = app_dir / "models.py"
            model_names = re.findall(r"^class\s+(\w+)\(.*models\.Model", _read(models_file), re.M)
            apps.append(
                {
                    "name": app_dir.name,
                    "path": f"backend/apps/{app_dir.name}",
                    "url_patterns": url_count,
                    "url_prefixes": url_prefixes,
                    "models": model_names,
                    "has_permissions_file": (app_dir / "permissions.py").is_file(),
                    "views_file": (app_dir / "views.py").is_file(),
                }
            )

    perm_classes: list[str] = []
    for py in (backend / "apps").rglob("permissions.py"):
        perm_classes += re.findall(r"^class\s+(\w+)\(.*Permission", _read(py), re.M)

    models_src = _read(backend / "apps" / "accounts" / "models.py")
    roles_block = re.search(r"ROLE_CHOICES\s*=\s*\[(.*?)\]", models_src, re.S)
    roles = re.findall(r"\(\"([a-z_]+)\",\s*\"([^\"]+)\"\)", roles_block.group(1)) if roles_block else []

    modules_block = re.search(r"MODULE_CHOICES\s*=\s*\[(.*?)\]", models_src, re.S)
    modules = re.findall(r"\(\"([a-z_]+)\",\s*\"([^\"]+)\"\)", modules_block.group(1)) if modules_block else []
    all_ids_m = re.search(r"ALL_MODULE_IDS\s*=\s*\[([^\]]+)\]", models_src)
    all_module_ids = re.findall(r"\"([^\"]+)\"", all_ids_m.group(1)) if all_ids_m else [m[0] for m in modules]

    serializers_src = _read(backend / "apps" / "accounts" / "serializers.py")
    has_role_module_filter = "get_accessible_modules" in serializers_src

    commands_dir = backend / "apps" / "accounts" / "management" / "commands"
    commands = sorted(p.stem for p in commands_dir.glob("*.py") if p.stem != "__init__") if commands_dir.is_dir() else []
    seed_commands = sorted(
        str(p.relative_to(backend)).replace("\\", "/")
        for p in backend.rglob("management/commands/*.py")
        if "seed" in p.name
    )

    e2e_tests = sorted(
        str(p.relative_to(cfg.repo_root)).replace("\\", "/") for p in (cfg.repo_root / "frontend" / "e2e").glob("*.ts")
    )
    pw_config = _read(cfg.repo_root / "frontend" / "playwright.config.ts")
    ports = re.findall(r"const\s+(FRONTEND|BACKEND)_PORT\s*=\s*(\d+)", pw_config)

    return {
        "apps": apps,
        "permission_classes": sorted(set(perm_classes)),
        "roles": [{"value": v, "label": l} for v, l in roles],
        "modules": [{"id": m, "label": l} for m, l in modules],
        "all_module_ids": all_module_ids,
        "has_role_module_filter": has_role_module_filter,
        "accounts_seed_commands": commands,
        "seed_commands": seed_commands,
        "e2e_tests": e2e_tests,
        "playwright_ports": dict(ports),
        "playwright_channel_windows": "msedge" if "msedge" in pw_config else None,
        "playwright_workers": 1 if "workers: 1" in pw_config else None,
    }


def _parse_docs(cfg: Config) -> dict[str, Any]:
    docs = cfg.repo_root / "docs"
    files = sorted(str(p.relative_to(cfg.repo_root)).replace("\\", "/") for p in docs.rglob("*.md")) if docs.is_dir() else []
    license_head = _read(cfg.repo_root / "LICENSE").splitlines()[:3]
    return {"doc_files": files, "license": " ".join(x.strip() for x in license_head)[:200]}


def run_inspection(cfg: Config) -> dict[str, Any]:
    data = {
        "generated_at": now_iso(),
        "git": _git_commit(cfg.repo_root),
        "frontend": _parse_frontend(cfg),
        "backend": _parse_backend(cfg),
        "documentation": _parse_docs(cfg),
    }
    write_json(cfg.catalog_dir / "inspection.json", data)
    return data
