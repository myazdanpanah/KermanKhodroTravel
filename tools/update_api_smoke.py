"""Smoke test for the update API against a scratch database."""

import json
import os
import sys
from pathlib import Path

import django

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nexivo.settings")
django.setup()

from django.test import Client  # noqa: E402

from apps.accounts.models import Company, User  # noqa: E402

company = Company.objects.create(name="Kerman Khodro", enabled_modules=[])
admin = User.objects.create_user(
    username="upd_admin", password="pass12345", role="admin", company=company,
)

client = Client()
client.force_login(admin)

out = {}

res = client.get("/api/v1/updates/")
out["overview"] = (res.status_code, list(json.loads(res.content).keys()))

res = client.put(
    "/api/v1/updates/settings/",
    data=json.dumps({
        "ftp_host": "backup.example.com",
        "ftp_port": 21,
        "ftp_username": "nexivo",
        "ftp_password": "secret",
        "ftp_directory": "/nexivo",
        "schedule_time": "03:30",
        "schedule_weekday": 5,
    }),
    content_type="application/json",
)
body = json.loads(res.content)
out["save_settings"] = (res.status_code, body["settings"]["ftp_configured"],
                        body["settings"]["ftp_password_set"], body["settings"]["schedule_time"])

res = client.post("/api/v1/updates/requests/", data=json.dumps({
    "scheduled_for": "2099-01-01T02:00:00+03:30",
}), content_type="application/json")
out["request"] = (res.status_code, json.loads(res.content)["request"]["status"])

res = client.get("/api/v1/updates/agent/due/")
out["agent_without_token"] = res.status_code

os.environ["UPDATE_AGENT_TOKEN"] = "tok"
res = client.get("/api/v1/updates/agent/due/", HTTP_X_UPDATE_TOKEN="tok")
out["agent_with_token"] = (res.status_code, json.loads(res.content))

res = client.post("/api/v1/updates/backups/", data=json.dumps({"kind": "database"}),
                  content_type="application/json")
out["backup"] = (res.status_code, json.loads(res.content))

res = client.post("/api/v1/updates/ftp/test/", data=json.dumps({}), content_type="application/json")
out["ftp_test"] = (res.status_code, json.loads(res.content).get("detail", "")[:60])

for key, value in out.items():
    print(f"{key}: {value}")
