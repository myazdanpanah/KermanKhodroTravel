"""Models for the update page: backup list, FTP target and the update window.

The app never changes the running code by itself. It records what an operator
asked for, keeps the backups, and lets a small host script pick the request up
when the chosen time arrives. That keeps the docker socket out of the web app.
"""

from __future__ import annotations

import datetime

from django.conf import settings
from django.db import models

from apps.db_manager.encryption import decrypt_value, encrypt_value


def default_window_time() -> datetime.time:
    return datetime.time(2, 0)


class UpdateSettings(models.Model):
    """One row, id=1, with everything the update page needs to remember."""

    repository = models.CharField(
        max_length=200,
        default="myazdanpanah/KermanKhodroTravel",
        help_text="GitHub owner/repo used for the version check.",
    )
    track_branch = models.CharField(max_length=100, default="main")
    github_token_encrypted = models.TextField(blank=True, default="")
    # Cache the last GitHub version check so we never hit the API more than
    # once a day (avoids rate limits on private repos).
    last_check_at = models.DateTimeField(null=True, blank=True)
    last_check_result = models.JSONField(default=dict, blank=True)

    # ── FTP target for off-server backups ───────────────────────────
    ftp_host = models.CharField(max_length=255, blank=True, default="")
    ftp_port = models.PositiveIntegerField(default=21)
    ftp_username = models.CharField(max_length=255, blank=True, default="")
    ftp_password_encrypted = models.TextField(blank=True, default="")
    ftp_directory = models.CharField(
        max_length=255, blank=True, default="/",
        help_text="Remote folder. It is created when missing.",
    )
    ftp_use_tls = models.BooleanField(default=False)

    # ── Update window ──────────────────────────────────────────────
    schedule_enabled = models.BooleanField(default=False)
    schedule_weekday = models.PositiveSmallIntegerField(
        default=5, help_text="0 = Monday … 6 = Sunday",
    )
    schedule_time = models.TimeField(default=default_window_time)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Update settings"
        verbose_name_plural = "Update settings"

    def __str__(self) -> str:
        return f"Update settings ({self.repository})"

    @classmethod
    def load(cls) -> "UpdateSettings":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    @property
    def ftp_password(self) -> str:
        return decrypt_value(self.ftp_password_encrypted) if self.ftp_password_encrypted else ""

    @ftp_password.setter
    def ftp_password(self, value: str) -> None:
        self.ftp_password_encrypted = encrypt_value(value) if value else ""

    @property
    def ftp_configured(self) -> bool:
        return bool(self.ftp_host and self.ftp_username)

    @property
    def github_token(self) -> str:
        from apps.db_manager.encryption import decrypt_value
        return decrypt_value(self.github_token_encrypted) if self.github_token_encrypted else ""

    @github_token.setter
    def github_token(self, value: str) -> None:
        from apps.db_manager.encryption import encrypt_value
        self.github_token_encrypted = encrypt_value(value) if value else ""

    @property
    def github_configured(self) -> bool:
        return bool(self.github_token)


class BackupRecord(models.Model):
    """A file this app wrote to BACKUP_ROOT."""

    KIND_CHOICES = [
        ("database", "Database"),
        ("media", "Uploaded files"),
    ]

    filename = models.CharField(max_length=255)
    kind = models.CharField(max_length=20, choices=KIND_CHOICES)
    size_bytes = models.BigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    ftp_uploaded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.filename} ({self.size_bytes} bytes)"

    @property
    def path(self):
        from pathlib import Path

        return Path(settings.BACKUP_ROOT) / self.filename


class UpdateRequest(models.Model):
    """A request an operator made for a later update window."""

    STATUS_CHOICES = [
        ("queued", "Queued"),
        ("running", "Running"),
        ("done", "Done"),
        ("failed", "Failed"),
        ("cancelled", "Cancelled"),
    ]

    scheduled_for = models.DateTimeField(help_text="When the host may start the update.")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="queued")
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="update_requests",
    )
    requested_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    message = models.TextField(blank=True, default="")
    target_commit = models.CharField(max_length=64, blank=True, default="")

    class Meta:
        ordering = ["-scheduled_for"]

    def __str__(self) -> str:
        return f"update {self.scheduled_for:%Y-%m-%d %H:%M} ({self.status})"
