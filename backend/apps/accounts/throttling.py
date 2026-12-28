"""Login/refresh throttling.

The company has one fixed IP and 8-10 users sign in at the same time, so the
per-IP bucket must be generous. Brute force is stopped per account in the login
view (failed-attempt lockout) instead of by a tiny IP limit.
"""

from rest_framework.throttling import SimpleRateThrottle


class LoginRateThrottle(SimpleRateThrottle):
    scope = "login"

    def get_rate(self):
        # Read the rate from settings on each call so a settings override (or a
        # changed LOGIN_THROTTLE_RATE) is honoured without a restart.
        from django.conf import settings

        rates = settings.REST_FRAMEWORK.get("DEFAULT_THROTTLE_RATES", {})
        rate = rates.get(self.scope)
        if not rate:
            from rest_framework.exceptions import ImproperlyConfigured

            raise ImproperlyConfigured(f"No default throttle rate set for '{self.scope}' scope.")
        return rate

    def get_cache_key(self, request, view):
        return self.cache_format % {
            "scope": self.scope,
            "ident": self.get_ident(request),
        }
