"""Configuration loading for KKT AutoGuide."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml


def autoguide_root() -> Path:
    """Return the autoguide/ directory (the package lives in autoguide/src/kkt_autoguide)."""
    env = os.environ.get("AUTOGUIDE_HOME")
    if env:
        return Path(env).resolve()
    return Path(__file__).resolve().parents[2]


def load_dotenv(path: Path) -> None:
    """Load KEY=VALUE pairs from a .env file without overriding real env vars."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def _load_yaml(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh) or {}


@dataclass
class Config:
    home: Path
    project: dict[str, Any]
    capture: dict[str, Any]
    output: dict[str, Any]
    voice: dict[str, Any]
    repo_root: Path
    workspace: Path
    runs_dir: Path
    catalog_dir: Path
    output_dir: Path
    pdf_dir: Path
    html_dir: Path
    video_dir: Path
    reports_dir: Path
    secrets: dict[str, str] = field(default_factory=dict)

    @property
    def fixture(self) -> dict[str, Any]:
        return self.project["fixture"]

    @property
    def branding(self) -> dict[str, Any]:
        return self.project["branding"]

    @property
    def runtime(self) -> dict[str, Any]:
        return self.project["runtime"]

    def path(self, value: str | Path) -> Path:
        """Resolve a path relative to the autoguide home."""
        p = Path(value)
        return p if p.is_absolute() else (self.home / p).resolve()

    def role_label(self, role: str) -> str:
        return self.fixture.get("roles", {}).get(role, {}).get("label", role)

    def role_user_label(self, role: str) -> str:
        return self.fixture.get("roles", {}).get(role, {}).get("user_label", role)

    def fixture_username(self, role: str) -> str:
        return f"{self.fixture.get('username_prefix', 'autoguide_')}{role}"

    def fixture_password(self) -> str:
        env = self.fixture.get("password_env", "AUTOGUIDE_FIXTURE_PASSWORD")
        value = os.environ.get(env)
        if not value:
            raise RuntimeError(
                f"Fixture password is not set. Set {env} in autoguide/.env (see .env.example)."
            )
        return value

    def fixture_totp_secret(self) -> str:
        env = self.fixture.get("totp_secret_env", "AUTOGUIDE_FIXTURE_TOTP_SECRET")
        value = os.environ.get(env)
        if not value:
            raise RuntimeError(
                f"Fixture TOTP secret is not set. Set {env} in autoguide/.env (see .env.example)."
            )
        return value


def load_config(home: Path | None = None) -> Config:
    home = (home or autoguide_root()).resolve()
    load_dotenv(home / ".env")
    project = _load_yaml(home / "config" / "project.yaml")
    capture = _load_yaml(home / "config" / "capture.yaml")
    output = _load_yaml(home / "config" / "output.yaml")
    voice = _load_yaml(home / "config" / "voice.yaml")
    repo_root = (home / project["project"]["repo_root"]).resolve()
    paths = output["paths"]
    return Config(
        home=home,
        project=project,
        capture=capture,
        output=output,
        voice=voice,
        repo_root=repo_root,
        workspace=home / paths["workspace"],
        runs_dir=home / paths["runs"],
        catalog_dir=home / paths["catalog"],
        output_dir=home / paths["output"],
        pdf_dir=home / paths["pdf"],
        html_dir=home / paths["html"],
        video_dir=home / paths["video"],
        reports_dir=home / paths["reports"],
    )
