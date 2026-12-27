"""API for the update page: version check, backups, FTP upload and the window."""

from __future__ import annotations

import os

from django.conf import settings
from django.http import FileResponse, HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import services
from .models import BackupRecord, UpdateRequest, UpdateSettings


def _admin(user) -> bool:
    return bool(user and user.is_authenticated and (user.is_superuser or user.role in ("admin", "ceo")))


def _forbidden():
    return Response({"detail": "فقط مدیر سیستم به این بخش دسترسی دارد."}, status=403)


def _agent_ok(request) -> bool:
    expected = os.environ.get("UPDATE_AGENT_TOKEN", "")
    if not expected:
        return False
    return request.headers.get("X-Update-Token", "") == expected


def _settings_payload(config: UpdateSettings) -> dict:
    return {
        "repository": config.repository,
        "track_branch": config.track_branch,
        "ftp_host": config.ftp_host,
        "ftp_port": config.ftp_port,
        "ftp_username": config.ftp_username,
        "ftp_directory": config.ftp_directory,
        "ftp_use_tls": config.ftp_use_tls,
        "ftp_configured": config.ftp_configured,
        "ftp_password_set": bool(config.ftp_password_encrypted),
        "github_token_set": bool(config.github_token_encrypted),
        "schedule_enabled": config.schedule_enabled,
        "schedule_weekday": config.schedule_weekday,
        "schedule_time": config.schedule_time.strftime("%H:%M") if config.schedule_time else "02:00",
    }


def _backup_payload(record: BackupRecord) -> dict:
    return {
        "id": record.id,
        "filename": record.filename,
        "kind": record.kind,
        "size_bytes": record.size_bytes,
        "created_at": record.created_at,
        "ftp_uploaded_at": record.ftp_uploaded_at,
    }


def _request_payload(item: UpdateRequest) -> dict:
    return {
        "id": item.id,
        "scheduled_for": item.scheduled_for,
        "status": item.status,
        "message": item.message,
        "requested_at": item.requested_at,
        "finished_at": item.finished_at,
    }


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def overview(request):
    if not _admin(request.user):
        return _forbidden()
    config = UpdateSettings.load()
    return Response({
        "version": os.environ.get("APP_VERSION", "unknown"),
        "settings": _settings_payload(config),
        "backups": [_backup_payload(item) for item in BackupRecord.objects.all()[:20]],
        "requests": [_request_payload(item) for item in UpdateRequest.objects.all()[:10]],
        "backup_root": str(settings.BACKUP_ROOT),
        "delete_supported": True,
    })


@api_view(["PUT", "PATCH"])
@permission_classes([IsAuthenticated])
def save_settings(request):
    if not _admin(request.user):
        return _forbidden()
    config = UpdateSettings.load()
    data = request.data
    for field in ("repository", "track_branch", "ftp_host", "ftp_username", "ftp_directory"):
        if field in data:
            setattr(config, field, str(data[field]).strip())
    if "ftp_port" in data:
        try:
            config.ftp_port = int(data["ftp_port"])
        except (TypeError, ValueError):
            return Response({"detail": "پورت FTP باید عدد باشد."}, status=400)
    if "ftp_use_tls" in data:
        config.ftp_use_tls = bool(data["ftp_use_tls"])
    if "schedule_enabled" in data:
        config.schedule_enabled = bool(data["schedule_enabled"])
    if "schedule_weekday" in data:
        try:
            config.schedule_weekday = max(0, min(6, int(data["schedule_weekday"])))
        except (TypeError, ValueError):
            return Response({"detail": "روز هفته نامعتبر است."}, status=400)
    if "schedule_time" in data:
        raw = str(data["schedule_time"])
        parts = raw.split(":")
        if len(parts) >= 2 and parts[0].isdigit() and parts[1].isdigit():
            from datetime import time as dt_time

            config.schedule_time = dt_time(int(parts[0]) % 24, int(parts[1]) % 60)
        else:
            return Response({"detail": "زمان باید به شکل HH:MM باشد."}, status=400)
    # An empty password keeps the saved one; clearing it needs an explicit flag.
    if data.get("ftp_password"):
        config.ftp_password = str(data["ftp_password"])
    elif data.get("clear_ftp_password"):
        config.ftp_password = ""
    if data.get("github_token"):
        config.github_token = str(data["github_token"])
    elif data.get("clear_github_token"):
        config.github_token = ""
    config.save()
    return Response({"settings": _settings_payload(config)})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def check_version(request):
    if not _admin(request.user):
        return _forbidden()
    return Response(services.check_remote(UpdateSettings.load()))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def create_backup(request):
    if not _admin(request.user):
        return _forbidden()
    kind = str(request.data.get("kind") or "database")
    try:
        if kind == "media":
            record = services.create_media_backup()
        elif kind == "database":
            record = services.create_database_backup()
        else:
            return Response({"detail": "نوع بکاپ نامعتبر است."}, status=400)
    except RuntimeError as exc:
        return Response({"detail": str(exc)}, status=400)
    return Response({"backup": _backup_payload(record)}, status=201)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def download_backup(request, pk: int):
    if not _admin(request.user):
        return _forbidden()
    record = BackupRecord.objects.filter(pk=pk).first()
    if not record or not record.path.exists():
        return Response({"detail": "فایل بکاپ پیدا نشد."}, status=404)
    return FileResponse(
        services.backup_bytes(record),
        as_attachment=True,
        filename=record.filename,
        content_type="application/octet-stream",
    )


@api_view(["DELETE"])
@permission_classes([IsAuthenticated])
def delete_backup(request, pk: int):
    if not _admin(request.user):
        return _forbidden()
    record = BackupRecord.objects.filter(pk=pk).first()
    if not record:
        return Response({"detail": "فایل بکاپ پیدا نشد."}, status=404)
    try:
        record.path.unlink(missing_ok=True)
    except OSError:
        pass
    record.delete()
    return HttpResponse(status=204)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def upload_backup(request, pk: int):
    if not _admin(request.user):
        return _forbidden()
    record = BackupRecord.objects.filter(pk=pk).first()
    if not record:
        return Response({"detail": "فایل بکاپ پیدا نشد."}, status=404)
    try:
        services.upload_to_ftp(record, UpdateSettings.load())
    except Exception as exc:  # noqa: BLE001 - the message is shown to the operator
        return Response({"detail": f"ارسال به FTP ناموفق بود: {exc}"}, status=400)
    return Response({"backup": _backup_payload(record)})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def restore_backup(request, pk: int):
    """Put a backup file back: the whole database, or the uploaded files."""
    if not _admin(request.user):
        return _forbidden()
    record = BackupRecord.objects.filter(pk=pk).first()
    if not record or not record.path.exists():
        return Response({"detail": "فایل بکاپ پیدا نشد."}, status=404)
    # Typing the file name is the guard: a restore replaces live data.
    if str(request.data.get("confirm") or "") != record.filename:
        return Response(
            {"detail": "برای بازگردانی، نام فایل بکاپ را در کادر تأیید بنویسید."},
            status=400,
        )
    try:
        if record.kind == "database":
            services.restore_database_backup(record)
            message = "دیتابیس از این بکاپ بازگردانی شد. یک بار از نو وارد شوید."
        else:
            files = services.restore_media_backup(record)
            message = f"{files} فایل از بکاپ بازگردانی شد."
    except RuntimeError as exc:
        return Response({"detail": str(exc)}, status=400)
    return Response({"detail": message, "kind": record.kind})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def test_ftp(request):
    if not _admin(request.user):
        return _forbidden()
    try:
        folder = services.test_ftp(UpdateSettings.load())
    except Exception as exc:  # noqa: BLE001
        return Response({"detail": f"اتصال برقرار نشد: {exc}"}, status=400)
    return Response({"detail": f"اتصال برقرار شد. پوشهٔ فعلی: {folder}"})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def request_update(request):
    if not _admin(request.user):
        return _forbidden()
    when = parse_datetime(str(request.data.get("scheduled_for") or ""))
    if when is None:
        return Response({"detail": "زمان اجرا نامعتبر است."}, status=400)
    if timezone.is_naive(when):
        when = timezone.make_aware(when)
    if when < timezone.now():
        return Response({"detail": "زمان اجرا باید در آینده باشد."}, status=400)
    item = UpdateRequest.objects.create(
        scheduled_for=when,
        requested_by=request.user,
        target_commit=str(request.data.get("target_commit") or "")[:64],
    )
    return Response({"request": _request_payload(item)}, status=201)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def request_update_now(request):
    """Queue an update for this moment after checking GitHub for new commits."""
    if not _admin(request.user):
        return _forbidden()
    check = services.check_remote(UpdateSettings.load())
    if check.get("error"):
        return Response({"detail": check["error"], "check": check}, status=400)
    behind = check.get("behind_by") or 0
    if behind <= 0:
        return Response({"already_up_to_date": True, "check": check})
    target = (check.get("commits") or [{}])[0].get("sha", "")
    item = UpdateRequest.objects.create(
        scheduled_for=timezone.now(),
        requested_by=request.user,
        target_commit=str(target)[:64],
    )
    return Response({"request": _request_payload(item), "check": check}, status=201)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def cancel_update(request, pk: int):
    if not _admin(request.user):
        return _forbidden()
    item = UpdateRequest.objects.filter(pk=pk).first()
    if not item:
        return Response({"detail": "درخواست پیدا نشد."}, status=404)
    if item.status in ("running", "done"):
        return Response({"detail": "این درخواست دیگر قابل لغو نیست."}, status=400)
    item.status = "cancelled"
    item.save(update_fields=["status"])
    return Response({"request": _request_payload(item)})


# ── Host agent ──────────────────────────────────────────────────────
# The deploy script on the host calls these with X-Update-Token. The web app
# never runs the update itself, so the docker socket stays off the container.


@api_view(["GET"])
@permission_classes([])
def agent_due(request):
    if not _agent_ok(request):
        return Response({"detail": "forbidden"}, status=403)
    item = (
        UpdateRequest.objects.filter(status="queued", scheduled_for__lte=timezone.now())
        .order_by("scheduled_for")
        .first()
    )
    if not item:
        return Response({"request": None})
    item.status = "running"
    item.save(update_fields=["status"])
    return Response({"request": {"id": item.id, "target_commit": item.target_commit}})


@api_view(["POST"])
@permission_classes([])
def agent_result(request, pk: int):
    if not _agent_ok(request):
        return Response({"detail": "forbidden"}, status=403)
    item = UpdateRequest.objects.filter(pk=pk).first()
    if not item:
        return Response({"detail": "not found"}, status=404)
    status = "done" if request.data.get("ok") else "failed"
    item.status = status
    item.message = str(request.data.get("message") or "")[:2000]
    item.finished_at = timezone.now()
    item.save(update_fields=["status", "message", "finished_at"])
    return Response({"request": _request_payload(item)})
