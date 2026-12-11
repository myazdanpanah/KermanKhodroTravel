"""
ASGI config for Nexivo project.

Supports HTTP and WebSocket protocols via Django Channels.
"""
import os
from urllib.parse import parse_qs

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "nexivo.settings")

# Initialize Django before importing routing
django_asgi_app = get_asgi_application()

try:
    from channels.auth import AuthMiddlewareStack
    from channels.db import database_sync_to_async
    from channels.routing import ProtocolTypeRouter, URLRouter
    from apps.ai_insights.routing import websocket_urlpatterns as ai_ws_urlpatterns
    from apps.messaging.routing import websocket_urlpatterns as messaging_ws_urlpatterns
    _ws_urlpatterns = ai_ws_urlpatterns + messaging_ws_urlpatterns
except ImportError:
    _ws_urlpatterns = []


@database_sync_to_async
def _user_from_token(token):
    """Resolve a JWT sent in the query string to a user, or None."""
    import jwt
    from django.conf import settings
    from django.contrib.auth import get_user_model

    try:
        payload = jwt.decode(
            token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM]
        )
        return get_user_model().objects.filter(
            id=payload["user_id"], is_active=True
        ).first()
    except Exception:
        return None


class JWTAuthMiddleware:
    """Authenticate a WebSocket from the `?token=` query parameter.

    The browser cannot set an Authorization header on a WebSocket, so the
    frontend sends its JWT in the URL. A session user from AuthMiddlewareStack
    stays in place when the token is missing or invalid.
    """

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        scope = dict(scope)
        try:
            params = parse_qs(scope.get("query_string", b"").decode())
            token = (params.get("token") or [None])[0]
        except Exception:
            token = None

        if token:
            user = await _user_from_token(token)
            if user is not None:
                scope["user"] = user

        return await self.inner(scope, receive, send)


if _ws_urlpatterns:
    application = ProtocolTypeRouter({
        "http": django_asgi_app,
        "websocket": AuthMiddlewareStack(
            JWTAuthMiddleware(URLRouter(_ws_urlpatterns))
        ),
    })
else:
    application = django_asgi_app
