"""Backups, FTP upload and the GitHub version check.

Everything here runs inside the web container. It reads the database with the
pg_dump client and the uploaded files with Python's tarfile, so no docker
socket is needed.
"""

from __future__ import annotations

import ftplib
import io
import logging
import os
import subprocess
import tarfile
from datetime import datetime
from pathlib import Path

import requests
from django.conf import settings
from django.utils import timezone

from .models import BackupRecord, UpdateSettings

logger = logging.getLogger("updater")

GITHUB_API = "https://api.github.com"


def backup_root() -> Path:
    root = Path(settings.BACKUP_ROOT)
    root.mkdir(parents=True, exist_ok=True)
    return root


def _stamp() -> str:
    return datetime.now().strftime("%Y%m%d_%H%M")


def create_database_backup() -> BackupRecord:
    """Dump the whole database in the custom format pg_restore reads."""
    filename = f"before_{_stamp()}.dump"
    target = backup_root() / filename
    env = {**os.environ, "PGPASSWORD": settings.DATABASES["default"]["PASSWORD"]}
    cmd = [
        "pg_dump",
        "-h", settings.DATABASES["default"]["HOST"],
        "-p", str(settings.DATABASES["default"]["PORT"]),
        "-U", settings.DATABASES["default"]["USER"],
        "-d", settings.DATABASES["default"]["NAME"],
        "-Fc",
        "-f", str(target),
    ]
    try:
        subprocess.run(cmd, check=True, env=env, capture_output=True, timeout=3600)
    except FileNotFoundError as exc:
        raise RuntimeError("pg_dump is not installed in this image") from exc
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(exc.stderr.decode(errors="replace")[:500]) from exc
    if target.stat().st_size == 0:
        raise RuntimeError("pg_dump wrote an empty file")
    return BackupRecord.objects.create(
        filename=filename, kind="database", size_bytes=target.stat().st_size,
    )


def create_media_backup() -> BackupRecord:
    """Archive uploaded files (media + private office attachments)."""
    filename = f"media_{_stamp()}.tar.gz"
    target = backup_root() / filename
    media_root = Path(settings.MEDIA_ROOT)
    private_root = Path(settings.OFFICE_ATTACHMENT_ROOT).parent
    with tarfile.open(target, "w:gz") as archive:
        if media_root.exists():
            archive.add(media_root, arcname="media")
        if private_root.exists():
            archive.add(private_root, arcname="private_media")
    return BackupRecord.objects.create(
        filename=filename, kind="media", size_bytes=target.stat().st_size,
    )


def restore_database_backup(record: BackupRecord) -> None:
    """Load a .dump file over the live database.

    This drops and recreates the schema, so the caller must be an admin and
    must confirm the file name. The app's own connections are closed first:
    pg_restore needs exclusive locks, and an open connection would block it.
    """
    if record.kind != "database":
        raise RuntimeError("این فایل بکاپ دیتابیس نیست.")
    path = record.path
    if not path.exists():
        raise RuntimeError("فایل بکاپ روی سرور پیدا نشد.")

    from django.db import connections

    connections.close_all()

    db = settings.DATABASES["default"]
    env = {**os.environ, "PGPASSWORD": db["PASSWORD"]}
    cmd = [
        "pg_restore",
        "--host", str(db["HOST"]),
        "--port", str(db["PORT"]),
        "--username", str(db["USER"]),
        "--dbname", str(db["NAME"]),
        "--clean",
        "--if-exists",
        "--no-owner",
        "--single-transaction",
        "--exit-on-error",
        str(path),
    ]
    try:
        subprocess.run(cmd, check=True, env=env, capture_output=True, timeout=3600)
    except FileNotFoundError as exc:
        raise RuntimeError("pg_restore در این ایمیج نصب نیست.") from exc
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(exc.stderr.decode(errors="replace")[:500]) from exc


def restore_media_backup(record: BackupRecord) -> int:
    """Unpack a media archive into MEDIA_ROOT. Returns the number of files."""
    if record.kind != "media":
        raise RuntimeError("این فایل بکاپ فایل‌ها نیست.")
    path = record.path
    if not path.exists():
        raise RuntimeError("فایل بکاپ روی سرور پیدا نشد.")

    with tarfile.open(path, "r:gz") as archive:
        members = archive.getmembers()
    legacy = not any(
        (m.name or "").split("/")[0] in ("media", "private_media")
        for m in members if m.name
    )
    root = Path(settings.MEDIA_ROOT).resolve() if legacy else Path(settings.BASE_DIR).resolve()
    root.mkdir(parents=True, exist_ok=True)
    count = 0
    with tarfile.open(path, "r:gz") as archive:
        members = archive.getmembers()
        for member in members:
            # A crafted archive could carry "../../etc/passwd"; refuse those.
            target = (root / member.name).resolve()
            if target != root and root not in target.parents:
                raise RuntimeError("این بکاپ مسیر نامعتبر دارد و بازگردانی نشد.")
            if member.isfile():
                count += 1
        try:
            archive.extractall(root, filter="data")
        except TypeError:  # Python without the extraction filter
            archive.extractall(root)
    return count


def check_remote(config: UpdateSettings) -> dict:
    """Compare the running commit with the tracked branch on GitHub.

    Cached for 24 hours to stay under GitHub rate limits; a private repo can
    be reached with the configured token.
    """
    from datetime import timedelta

    local = os.environ.get("APP_VERSION", "").strip()
    branch = config.track_branch or "main"
    now = timezone.now()
    # Serve the cached result if it is less than a day old.
    if config.last_check_at and config.last_check_result and (now - config.last_check_at) < timedelta(hours=24):
        cached = dict(config.last_check_result)
        cached["checked_at"] = config.last_check_at.isoformat()
        if not cached.get("local_version"):
            cached["local_version"] = local
        return cached

    result = {
        "repository": config.repository,
        "branch": branch,
        "local_version": local,
        "remote_version": "",
        "behind_by": None,
        "commits": [],
        "checked_at": now.isoformat(),
        "error": "",
    }
    if not local or local == "unknown":
        result["error"] = "نسخهٔ نصب‌شده مشخص نیست؛ APP_VERSION در .env تنظیم شود."
        _cache_check(config, result, now)
        return result

    url = f"{GITHUB_API}/repos/{config.repository}/compare/{local}...{branch}"
    headers = {"Accept": "application/vnd.github+json"}
    token = getattr(config, "github_token", "")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        response = requests.get(url, timeout=15, headers=headers)
        if response.status_code == 404:
            result["error"] = "ریپازیتوری یا نسخه پیدا نشد."
            _cache_check(config, result, now)
            return result
        if response.status_code == 403:
            result["error"] = "محدودیت درخواست گیت‌هاب؛ چند دقیقه بعد دوباره تلاش کنید."
            _cache_check(config, result, now)
            return result
        response.raise_for_status()
        data = response.json()
    except requests.RequestException as exc:
        logger.warning("update check failed: %s", exc)
        result["error"] = "ارتباط با گیت‌هاب برقرار نشد."
        _cache_check(config, result, now)
        return result

    result["behind_by"] = data.get("behind_by", 0)
    result["remote_version"] = (data.get("commits") or [{}])[-1].get("sha", "")[:7] if data.get("commits") else local
    result["commits"] = [
        {
            "sha": (item.get("sha") or "")[:7],
            "message": (item.get("commit", {}).get("message") or "").splitlines()[0][:120],
            "date": item.get("commit", {}).get("author", {}).get("date", ""),
        }
        for item in (data.get("commits") or [])
    ]
    _cache_check(config, result, now)
    return result


def _cache_check(config, result, now):
    try:
        config.last_check_at = now
        config.last_check_result = {k: v for k, v in result.items() if k != "checked_at"}
        config.save(update_fields=["last_check_at", "last_check_result"])
    except Exception:  # noqa: BLE001
        logger.warning("could not cache github check result")


def _connect_ftp(config: UpdateSettings) -> ftplib.FTP:
    if not config.ftp_configured:
        raise RuntimeError("سرور FTP تنظیم نشده است.")
    factory = ftplib.FTP_TLS if config.ftp_use_tls else ftplib.FTP
    ftp = factory()
    ftp.connect(config.ftp_host, config.ftp_port, timeout=30)
    ftp.login(config.ftp_username, config.ftp_password)
    if config.ftp_use_tls:
        ftp.prot_p()
    return ftp


def _ensure_remote_dir(ftp: ftplib.FTP, directory: str) -> None:
    """Walk a remote path and create any missing folder on the way."""
    current = ftp.pwd()
    try:
        for part in [p for p in directory.split("/") if p]:
            try:
                ftp.cwd(part)
            except ftplib.error_perm:
                ftp.mkd(part)
                ftp.cwd(part)
    finally:
        ftp.cwd(current)


def upload_to_ftp(record: BackupRecord, config: UpdateSettings) -> None:
    path = record.path
    if not path.exists():
        raise RuntimeError("فایل بکاپ پیدا نشد.")
    ftp = _connect_ftp(config)
    try:
        _ensure_remote_dir(ftp, config.ftp_directory or "/")
        with path.open("rb") as handle:
            ftp.storbinary(f"STOR {record.filename}", handle)
    finally:
        try:
            ftp.quit()
        except Exception:  # noqa: BLE001 - closing must never mask the upload error
            ftp.close()
    record.ftp_uploaded_at = timezone.now()
    record.save(update_fields=["ftp_uploaded_at"])


def test_ftp(config: UpdateSettings) -> str:
    """Connect, list the folder, and report the name the server gives."""
    ftp = _connect_ftp(config)
    try:
        return ftp.pwd()
    finally:
        try:
            ftp.quit()
        except Exception:  # noqa: BLE001
            ftp.close()


def backup_bytes(record: BackupRecord) -> io.BufferedReader:
    return record.path.open("rb")
