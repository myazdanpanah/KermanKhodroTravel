"""Seed (idempotently) the AutoGuide test users inside the existing company.

Run through the backend virtualenv:
    .venv/Scripts/python.exe autoguide/src/kkt_autoguide/runtime/seed_fixture.py

The company is looked up by name in the local development database. AutoGuide
does not create a company and never changes the enabled modules of the company.
Only the autoguide_* users are created or reset. The password comes from the
environment (AUTOGUIDE_FIXTURE_PASSWORD) and is never printed.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
AUTOGUIDE_HOME = ROOT / "autoguide"
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(AUTOGUIDE_HOME / "src"))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nexivo.settings")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def _load_env() -> None:
    env_file = AUTOGUIDE_HOME / ".env"
    if env_file.is_file():
        for raw in env_file.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env()

import django  # noqa: E402

django.setup()

from django.contrib.auth import get_user_model  # noqa: E402
from django.utils import timezone  # noqa: E402

from apps.accounts.models import Company  # noqa: E402
from kkt_autoguide.config import load_config  # noqa: E402

User = get_user_model()


def main() -> int:
    cfg = load_config(AUTOGUIDE_HOME)
    fixture = cfg.fixture
    company_name = fixture["company_name"]
    password = os.environ.get(fixture["password_env"])
    if not password:
        print(json.dumps({"ok": False, "error": f"{fixture['password_env']} is not set"}, ensure_ascii=False))
        return 2
    totp_secret = os.environ.get(fixture.get("totp_secret_env", "AUTOGUIDE_FIXTURE_TOTP_SECRET"))
    if not totp_secret:
        print(
            json.dumps(
                {"ok": False, "error": f"{fixture.get('totp_secret_env', 'AUTOGUIDE_FIXTURE_TOTP_SECRET')} is not set"},
                ensure_ascii=False,
            )
        )
        return 2

    company = Company.objects.filter(name=company_name).first()
    if company is None:
        if fixture.get("create_company"):
            company = Company.objects.create(name=company_name)
        else:
            print(
                json.dumps(
                    {"ok": False, "error": f"company '{company_name}' was not found in the database"},
                    ensure_ascii=False,
                )
            )
            return 3
    # The module settings of the existing company are read-only for AutoGuide.

    prefix = fixture.get("username_prefix", "autoguide_")
    email_domain = fixture.get("email_domain", "autoguide.local")
    users = []
    for role, meta in fixture["roles"].items():
        username = f"{prefix}{role}"
        user, _ = User.objects.get_or_create(
            username=username,
            defaults={
                "company": company,
                "role": role,
                "first_name": meta.get("user_label", role),
                "last_name": "",
                "email": f"{username}@{email_domain}",
            },
        )
        user.company = company
        user.role = role
        user.first_name = meta.get("user_label", role)
        user.last_name = ""
        user.email = f"{username}@{email_domain}"
        user.is_staff = False
        user.is_superuser = False
        user.is_active = True
        # Match real users: shareholder/chairman have can_view off, so the
        # finance card follows business permissions, not role defaults.
        user.can_view = role not in ("shareholder", "chairman")
        user.set_password(password)
        # 2FA is mandatory: every test user has TOTP enabled with the test secret.
        user.totp_secret = totp_secret
        user.totp_pending_secret = ""
        user.totp_last_used_step = 0
        user.totp_enabled = True
        user.totp_confirmed_at = timezone.now()
        user.save()
        users.append({"username": username, "role": role, "id": user.id})

    summary = {
        "ok": True,
        "company": company.name,
        "company_id": company.id,
        "enabled_modules": list(company.enabled_modules or []),
        "users": users,
    }
    print(json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
