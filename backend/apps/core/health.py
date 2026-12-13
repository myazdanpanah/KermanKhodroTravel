"""Liveness endpoint for the production compose healthcheck and the deploy script.

The URL is /health/ and it needs no login, so a load balancer or an uptime
probe can call it. It reports only fixed names and a version string: no host
names, no credentials, no stack traces.
"""

from __future__ import annotations

import logging
import os

from django.core.cache import cache
from django.db import connections
from django.http import JsonResponse
from django.views.decorators.http import require_GET

logger = logging.getLogger("core.health")

# One cache probe per process keeps the endpoint cheap under a 10s healthcheck.
PROBE_KEY = "health:probe"


def _database_ok() -> bool:
    try:
        with connections["default"].cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return True
    except Exception as exc:  # noqa: BLE001 - any failure means "not ready"
        logger.warning("health: database check failed: %s", exc)
        return False


def _cache_ok() -> bool:
    """Redis backs the cache and the channels layer, so a failed write matters."""
    try:
        cache.set(PROBE_KEY, "1", 10)
        return cache.get(PROBE_KEY) == "1"
    except Exception as exc:  # noqa: BLE001
        logger.warning("health: cache check failed: %s", exc)
        return False


@require_GET
def health_view(request):
    checks = {"database": _database_ok(), "cache": _cache_ok()}
    ready = all(checks.values())
    body = {
        "status": "ok" if ready else "degraded",
        "version": os.environ.get("APP_VERSION", ""),
        "checks": checks,
    }
    return JsonResponse(body, status=200 if ready else 503)
