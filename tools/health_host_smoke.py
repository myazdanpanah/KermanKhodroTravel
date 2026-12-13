"""Check that /health/ answers on loopback even when ALLOWED_HOSTS is a domain."""

import os
import sys
from pathlib import Path

import django

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nexivo.settings")
django.setup()

from django.conf import settings  # noqa: E402
from django.test import Client  # noqa: E402

print("ALLOWED_HOSTS:", settings.ALLOWED_HOSTS)
print("configured domain allowed:", "erp.example.com" in settings.ALLOWED_HOSTS)

for host in ("127.0.0.1", "localhost", "erp.example.com", "evil.example.com"):
    response = Client().get("/health/", HTTP_HOST=host)
    print(f"GET /health/  Host: {host:20} -> {response.status_code}")

response = Client().get("/api/v1/updates/", HTTP_HOST="127.0.0.1")
print(f"GET /api/v1/updates/ Host: 127.0.0.1 -> {response.status_code}")
