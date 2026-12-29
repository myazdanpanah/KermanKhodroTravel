"""Scenario Generator: propose scenarios for capabilities that do not have one yet."""

from __future__ import annotations

from typing import Any

from ..config import Config
from ..util import read_json, write_json
from .registry import load_all


def generate_suggestions(cfg: Config) -> dict[str, Any]:
    catalog_path = cfg.catalog_dir / "catalog.json"
    catalog = read_json(catalog_path) if catalog_path.is_file() else {"capabilities": []}
    scenarios = load_all(cfg)
    covered = set()
    for s in scenarios:
        covered.add(s.id)
        covered.update(s.audience.roles and [])

    existing_ids = {s.id for s in scenarios}
    suggestions = []
    for cap in catalog.get("capabilities", []):
        if cap.get("scenarios"):
            continue
        if cap["id"] in existing_ids:
            continue
        if not cap.get("enabled", False):
            continue
        suggestions.append(
            {
                "capability_id": cap["id"],
                "module": cap["module"],
                "route": cap.get("route"),
                "page_file": cap.get("page_file"),
                "suggested_scenario_id": f"{cap['module']}.{cap['name_technical'].lower().replace('_', '-')}".replace(".page.", "."),
                "reason": "قابلیت فعال است ولی سناریوی آموزشی تأییدشده ندارد.",
                "status": "proposed",
            }
        )
    result = {
        "scenarios": [{"id": s.id, "title": s.title, "module": s.module, "roles": s.audience.roles} for s in scenarios],
        "suggestions": suggestions,
        "coverage": {
            "scenarios": len(scenarios),
            "capabilities": len(catalog.get("capabilities", [])),
            "covered_capability_ids": sorted({s.id for s in scenarios if s.id in {c["id"] for c in catalog.get("capabilities", [])}}),
        },
    }
    write_json(cfg.catalog_dir / "scenario_suggestions.json", result)
    return result
