"""Update page routes. They live under /api/v1/updates/."""

from django.urls import path

from . import views

urlpatterns = [
    path("", views.overview, name="update-overview"),
    path("settings/", views.save_settings, name="update-settings"),
    path("check/", views.check_version, name="update-check"),
    path("backups/", views.create_backup, name="update-backup-create"),
    path("backups/<int:pk>/download/", views.download_backup, name="update-backup-download"),
    path("backups/<int:pk>/delete/", views.delete_backup, name="update-backup-delete"),
    path("backups/<int:pk>/ftp/", views.upload_backup, name="update-backup-ftp"),
    path("backups/<int:pk>/restore/", views.restore_backup, name="update-backup-restore"),
    path("ftp/test/", views.test_ftp, name="update-ftp-test"),
    path("requests/", views.request_update, name="update-request-create"),
    path("requests/now/", views.request_update_now, name="update-request-now"),
    path("requests/<int:pk>/cancel/", views.cancel_update, name="update-request-cancel"),
    # Host agent; authenticated by the shared token header, not by a user.
    path("agent/due/", views.agent_due, name="update-agent-due"),
    path("agent/requests/<int:pk>/result/", views.agent_result, name="update-agent-result"),
]
