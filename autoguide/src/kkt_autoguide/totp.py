"""TOTP helper for the AutoGuide test users (2FA is mandatory).

The backend rejects a TOTP counter that was already used for a user. Two logins
for the same test user (runtime probe then scenario) can fall in the same
30-second step, so this helper waits for the next step instead of reusing a code.
"""

from __future__ import annotations

import time

import pyotp

# username -> last TOTP step (unix_time // 30) that was handed out.
_USED_STEP: dict[str, int] = {}
_STEP_SECONDS = 30


def next_code(secret: str, username: str = "") -> str:
    """Return a TOTP code that was not handed out before for this username."""
    now = time.time()
    step = int(now // _STEP_SECONDS)
    if username:
        last = _USED_STEP.get(username, -1)
        if step <= last:
            wait = (step + 1) * _STEP_SECONDS - now + 0.5
            if wait > 0:
                time.sleep(wait)
            now = time.time()
            step = int(now // _STEP_SECONDS)
        _USED_STEP[username] = step
    return pyotp.TOTP(secret).at(now)
