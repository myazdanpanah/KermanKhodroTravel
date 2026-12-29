"""Training Center payload shapes (plain dicts, no DRF serializer needed)."""

from __future__ import annotations

from apps.core.media import signed_media_url

MEDIA_PREFIX = "training/"

MODULE_LABELS: dict[str, str] = {
    "authentication": "ورود به سامانه",
    "bi_dashboard": "هوش تجاری",
    "crm": "مدیریت ارتباط با مشتریان",
    "finance": "امور مالی",
    "launcher": "لانچر",
    "notifications": "اعلانات",
    "office": "اتوماسیون اداری",
    "orbit": "پیام‌رسان Orbit",
    "settings": "تنظیمات",
}


def module_label(module: str) -> str:
    return MODULE_LABELS.get(module, module)


def _media_url(relative: str | None) -> str | None:
    if not relative:
        return None
    return signed_media_url(f"{MEDIA_PREFIX}{str(relative).lstrip('/')}")


def guide_summary(guide) -> dict:
    payload = guide.payload or {}
    return {
        "scenario_id": guide.scenario_id,
        "title": guide.title,
        "module": guide.module,
        "module_label": module_label(guide.module),
        "goal": payload.get("goal") or "",
        "roles": list(guide.roles or []),
        "role_labels": list(payload.get("role_labels") or []),
    }


def guide_detail(guide) -> dict:
    payload = guide.payload or {}
    steps = []
    for step in payload.get("steps") or []:
        steps.append(
            {
                "index": step.get("index"),
                "narration": step.get("narration") or "",
                "ui_text": step.get("ui_text"),
                "image_url": _media_url(step.get("image")),
            }
        )
    videos_in = payload.get("videos") or {}
    videos = {
        "narrated_url": _media_url(videos_in.get("narrated")),
        "subtitle_only_url": _media_url(videos_in.get("subtitle_only")),
        "srt_url": _media_url(videos_in.get("srt")),
        "vtt_url": _media_url(videos_in.get("vtt")),
    }
    data = guide_summary(guide)
    data.update(
        {
            "description": payload.get("description") or "",
            "preconditions": list(payload.get("preconditions") or []),
            "steps": steps,
            "expected_result": payload.get("expected_result") or "",
            "common_errors": list(payload.get("common_errors") or []),
            "security_note": payload.get("security_note") or "",
            "videos": videos,
            "pdf_url": _media_url(payload.get("pdf")),
            "generated_at": payload.get("generated_at") or "",
            "system_version": payload.get("system_version") or "",
        }
    )
    return data
