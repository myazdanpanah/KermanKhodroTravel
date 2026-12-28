import jwt
from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework import authentication, exceptions

User = get_user_model()

# Presence heartbeat window. Every authenticated request refreshes `last_seen_at`
# at most once per window, so the "online users" count on the launcher footer is
# real data without a database write on every single API call.
PRESENCE_HEARTBEAT_SECONDS = 60


def _touch_presence(user):
    from django.core.cache import cache
    from django.utils import timezone

    try:
        if cache.add(f"nx:presence:{user.pk}", 1, PRESENCE_HEARTBEAT_SECONDS):
            User.objects.filter(pk=user.pk).update(last_seen_at=timezone.now())
    except Exception:
        # Presence is best-effort telemetry; it must never fail a request.
        return


class JWTAuthentication(authentication.BaseAuthentication):
    """
    Custom JWT authentication for Nexivo.
    Token is sent in the Authorization header as 'Bearer <token>'.
    """

    keyword = "Bearer"

    def authenticate(self, request):
        auth_header = request.headers.get("Authorization", "")

        if not auth_header.startswith(f"{self.keyword} "):
            return None

        token = auth_header[len(self.keyword) + 1 :]

        try:
            payload = jwt.decode(
                token,
                settings.JWT_SECRET,
                algorithms=[settings.JWT_ALGORITHM],
            )
        except jwt.ExpiredSignatureError:
            raise exceptions.AuthenticationFailed("Token has expired.")
        except jwt.InvalidTokenError:
            raise exceptions.AuthenticationFailed("Invalid token.")

        # A refresh token must never work as an access token.
        if payload.get("type") not in (None, "access"):
            raise exceptions.AuthenticationFailed("Invalid token.")

        try:
            user = User.objects.get(id=payload["user_id"])
        except User.DoesNotExist:
            raise exceptions.AuthenticationFailed("User not found.")

        if not user.is_active:
            raise exceptions.AuthenticationFailed("User account is disabled.")

        # Password change or deactivation bumps token_version; older tokens die.
        if int(payload.get("tv", 0)) != int(getattr(user, "token_version", 0) or 0):
            raise exceptions.AuthenticationFailed("Token has been revoked.")

        _touch_presence(user)

        return (user, token)

    def authenticate_header(self, request):
        return self.keyword

    @staticmethod
    def generate_token(user):
        """Generate a short-lived access token (JWT_EXPIRATION_HOURS, 6h)."""
        from datetime import datetime, timedelta, timezone

        now = datetime.now(timezone.utc)
        payload = {
            "user_id": user.id,
            "username": user.username,
            "role": user.role,
            "type": "access",
            "tv": int(getattr(user, "token_version", 0) or 0),
            "exp": now + timedelta(hours=settings.JWT_EXPIRATION_HOURS),
            "iat": now,
        }
        return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)

    @staticmethod
    def generate_refresh_token(user):
        """Generate a refresh token valid for JWT_REFRESH_DAYS."""
        from datetime import datetime, timedelta, timezone

        now = datetime.now(timezone.utc)
        payload = {
            "user_id": user.id,
            "type": "refresh",
            "tv": int(getattr(user, "token_version", 0) or 0),
            "exp": now + timedelta(days=settings.JWT_REFRESH_DAYS),
            "iat": now,
        }
        return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)
