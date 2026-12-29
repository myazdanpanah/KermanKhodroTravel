"""Scenario registry: load, validate and persist YAML scenarios."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import ValidationError

from ..config import Config
from ..util import write_json
from .models import Scenario


class ScenarioError(Exception):
    pass


def scenarios_dir(cfg: Config) -> Path:
    return cfg.home / "scenarios"


def load_scenario_file(path: Path) -> Scenario:
    data: Any = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ScenarioError(f"{path}: scenario file must contain a YAML mapping")
    try:
        return Scenario.model_validate(data)
    except ValidationError as exc:
        raise ScenarioError(f"{path}: {exc}") from exc


def load_all(cfg: Config) -> list[Scenario]:
    out: list[Scenario] = []
    seen: dict[str, Path] = {}
    for path in sorted(scenarios_dir(cfg).rglob("*.yaml")):
        scenario = load_scenario_file(path)
        if scenario.id in seen:
            raise ScenarioError(f"duplicate scenario id {scenario.id}: {seen[scenario.id]} and {path}")
        seen[scenario.id] = path
        out.append(scenario)
    return out


def validate_all(cfg: Config) -> dict[str, Any]:
    """Validate all scenarios and write the registry snapshot."""
    errors: list[dict[str, str]] = []
    valid: list[Scenario] = []
    for path in sorted(scenarios_dir(cfg).rglob("*.yaml")):
        try:
            valid.append(load_scenario_file(path))
        except ScenarioError as exc:
            errors.append({"file": str(path), "error": str(exc)})
    ids = [s.id for s in valid]
    dupes = sorted({i for i in ids if ids.count(i) > 1})
    for d in dupes:
        errors.append({"file": d, "error": "duplicate scenario id"})
    registry = {
        "valid": not errors,
        "count": len(valid),
        "scenarios": [
            {
                "id": s.id,
                "title": s.title,
                "module": s.module,
                "roles": s.audience.roles,
                "steps": len(s.steps),
            }
            for s in valid
        ],
        "errors": errors,
    }
    write_json(cfg.catalog_dir / "scenario_registry.json", registry)
    return registry


def find_scenario(cfg: Config, scenario_id: str) -> Scenario:
    for s in load_all(cfg):
        if s.id == scenario_id:
            return s
    raise ScenarioError(f"Scenario not found: {scenario_id}")
