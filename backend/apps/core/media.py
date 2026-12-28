"""Signed URLs for files in MEDIA_ROOT.

Production nginx no longer serves /media/ to the public. A file is reachable
only through /api/v1/files/?t=<token>, where the token is signed by the server
and carries the path plus an expiry time. Serializers call ``signed_media_url``
so an <img> tag works without an Authorization header.
"""

import time

from django.core import signing
from urllib.parse import quote

MEDIA_URL_SALT = "nexivo.media"

# Short-lived links for private uploads (avatars, resumes, letterhead assets).
MEDIA_URL_MAX_AGE = 12 * 3600
# Branding images must keep working on the login screen for a long time.
PUBLIC_MEDIA_URL_MAX_AGE = 30 * 24 * 3600


def signed_media_url(name, *, max_age=MEDIA_URL_MAX_AGE):
    """Return a signed URL for a path relative to MEDIA_ROOT, or None."""
    name = str(name or "").strip().lstrip("/")
    if not name:
        return None
    payload = {"p": name, "e": int(time.time()) + int(max_age)}
    token = signing.dumps(payload, salt=MEDIA_URL_SALT, compress=True)
    return f"/api/v1/files/?t={quote(token, safe='')}"


def file_field_url(field, *, max_age=MEDIA_URL_MAX_AGE):
    """Return a signed URL for a FileField/ImageField value, or None."""
    if not field:
        return None
    try:
        name = field.name
    except Exception:
        return None
    return signed_media_url(name, max_age=max_age)
