"""Serve MEDIA_ROOT files through signed URLs.

The public /media/ location is closed in production nginx. This view checks the
signature and expiry, confirms the path stays inside MEDIA_ROOT, and then hands
the file to nginx with X-Accel-Redirect (or streams it itself when nginx is not
in front, e.g. in development and tests).
"""

import mimetypes
import time
from pathlib import Path
from urllib.parse import quote

from django.conf import settings
from django.core import signing
from django.http import FileResponse, Http404, HttpResponse
from django.views.decorators.http import require_GET

from .media import MEDIA_URL_SALT

# Types that could run script if the browser renders them inline on our origin.
UNSAFE_TYPES = {
    "text/html",
    "application/xhtml+xml",
    "image/svg+xml",
    "text/xml",
    "application/xml",
    "application/javascript",
    "text/javascript",
}


@require_GET
def serve_media(request):
    token = request.GET.get("t", "")
    if not token:
        raise Http404()
    try:
        payload = signing.loads(token, salt=MEDIA_URL_SALT, max_age=400 * 24 * 3600)
    except signing.BadSignature:
        raise Http404()
    if int(payload.get("e") or 0) < time.time():
        raise Http404()
    name = str(payload.get("p") or "")
    if not name:
        raise Http404()

    root = Path(settings.MEDIA_ROOT).resolve()
    target = (root / name).resolve()
    if root not in target.parents or not target.is_file():
        raise Http404()

    content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
    if content_type in UNSAFE_TYPES:
        # Never render user-uploaded HTML/SVG on the app origin.
        content_type = "application/octet-stream"

    if getattr(settings, "USE_X_ACCEL_REDIRECT", False):
        response = HttpResponse(status=200, content_type=content_type)
        response["X-Accel-Redirect"] = "/media/" + quote(name)
    else:
        response = FileResponse(target.open("rb"), content_type=content_type)
    response["Cache-Control"] = "private, max-age=3600"
    response["X-Content-Type-Options"] = "nosniff"
    response["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return response
