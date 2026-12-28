"""Tests for the security changes: refresh tokens, 2FA, login lockout, media."""

import tempfile
from pathlib import Path
from unittest import mock

import jwt
import pyotp
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.tests import PNG_1PX

User = get_user_model()

LOCMEM_CACHE = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}

# A fixed time that is not near a 30-second boundary (1700000010 % 30 == 10).
T0 = 1_700_000_010


def at(secret, offset=0):
    """TOTP code for T0 + offset seconds with the same active secret."""
    return pyotp.TOTP(secret).at(T0 + offset)


class CrmModuleAccessTests(TestCase):
    def test_user_with_crm_view_permission_gets_crm_module(self):
        from apps.accounts.models import Company

        company = Company.objects.create(name="CRM Co", enabled_modules=["crm"])
        user = User.objects.create_user(
            username="crm_ok",
            password="pass12345",
            role="employee",
            company=company,
            department="ops",
            can_crm_view=True,
        )
        res = APIClient().post(
            reverse("login"),
            {"username": "crm_ok", "password": "pass12345"},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertIn("crm", res.data["user"]["accessible_modules"])
        self.assertTrue(res.data["user"]["permissions"]["crm_view"])
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['token']}")
        modules = client.get(reverse("user-modules"), HTTP_HOST="localhost")
        self.assertIn("crm", [m["id"] for m in modules.data])


class TwoFactorAppLinksTests(TestCase):
    def test_app_links_return_qr_codes(self):
        res = APIClient().get(reverse("totp-app-links"))
        self.assertEqual(res.status_code, 200)
        for key in ("ios", "android"):
            self.assertTrue(res.data[key]["url"].startswith("https://"))
            self.assertTrue(res.data[key]["qr_data_url"].startswith("data:image/png;base64,"))


@override_settings(CACHES=LOCMEM_CACHE)
class RefreshTokenTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(username="ref_user", password="pass12345", role="sales")

    def _login(self):
        return self.client.post(
            reverse("login"),
            {"username": "ref_user", "password": "pass12345"},
            format="json",
        )

    def test_login_returns_six_hour_access_and_refresh(self):
        res = self._login()
        self.assertEqual(res.status_code, 200)
        self.assertIn("refresh", res.data)
        payload = jwt.decode(res.data["token"], settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        self.assertEqual(payload["type"], "access")
        delta = int(payload["exp"]) - int(payload["iat"])
        self.assertAlmostEqual(delta, settings.JWT_EXPIRATION_HOURS * 3600, delta=5)
        self.assertEqual(settings.JWT_EXPIRATION_HOURS, 6)

    def test_refresh_returns_new_access_token(self):
        res = self._login()
        refresh = res.data["refresh"]
        refreshed = self.client.post(reverse("token-refresh"), {"refresh": refresh}, format="json")
        self.assertEqual(refreshed.status_code, 200)
        self.assertTrue(refreshed.data["token"])
        self.assertEqual(refreshed.data["refresh"], refresh)

    def test_refresh_token_cannot_be_used_as_access(self):
        res = self._login()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['refresh']}")
        prof = self.client.get(reverse("profile"))
        self.assertIn(prof.status_code, (401, 403))

    def test_access_token_cannot_be_used_as_refresh(self):
        res = self._login()
        r = self.client.post(reverse("token-refresh"), {"refresh": res.data["token"]}, format="json")
        self.assertEqual(r.status_code, 401)

    def test_invalid_refresh_rejected(self):
        r = self.client.post(reverse("token-refresh"), {"refresh": "not-a-token"}, format="json")
        self.assertEqual(r.status_code, 401)


@override_settings(CACHES=LOCMEM_CACHE)
class LoginLockoutTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(username="lock_user", password="pass12345", role="sales")

    def tearDown(self):
        cache.clear()

    def test_lockout_after_repeated_failures(self):
        for _ in range(10):
            r = self.client.post(
                reverse("login"),
                {"username": "lock_user", "password": "wrong"},
                format="json",
            )
            self.assertEqual(r.status_code, 401)
        blocked = self.client.post(
            reverse("login"),
            {"username": "lock_user", "password": "pass12345"},
            format="json",
        )
        self.assertEqual(blocked.status_code, 429)

    def test_successful_login_resets_failure_count(self):
        for _ in range(5):
            self.client.post(reverse("login"), {"username": "lock_user", "password": "wrong"}, format="json")
        ok = self.client.post(
            reverse("login"), {"username": "lock_user", "password": "pass12345"}, format="json"
        )
        self.assertEqual(ok.status_code, 200)
        # Five more failures must not lock the account yet.
        for _ in range(5):
            r = self.client.post(
                reverse("login"), {"username": "lock_user", "password": "wrong"}, format="json"
            )
            self.assertEqual(r.status_code, 401)
        again = self.client.post(
            reverse("login"), {"username": "lock_user", "password": "pass12345"}, format="json"
        )
        self.assertEqual(again.status_code, 200)

    def test_ten_users_on_one_office_ip_can_sign_in_together(self):
        """The shared company IP must not be throttled for 8-10 users."""
        for i in range(10):
            User.objects.create_user(username=f"shared_ip_{i}", password="pass12345", role="sales")
        for i in range(10):
            r = self.client.post(
                reverse("login"),
                {"username": f"shared_ip_{i}", "password": "pass12345"},
                format="json",
            )
            self.assertEqual(r.status_code, 200, msg=f"user {i} got {r.status_code}")

    def test_login_throttle_blocks_flood_from_one_ip(self):
        rates = {
            **settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"],
            "login": "2/minute",
        }
        with override_settings(
            REST_FRAMEWORK={**settings.REST_FRAMEWORK, "DEFAULT_THROTTLE_RATES": rates}
        ):
            for _ in range(2):
                r = self.client.post(
                    reverse("login"), {"username": "lock_user", "password": "wrong"}, format="json"
                )
                self.assertEqual(r.status_code, 401)
            blocked = self.client.post(
                reverse("login"), {"username": "lock_user", "password": "wrong"}, format="json"
            )
            self.assertEqual(blocked.status_code, 429)


@override_settings(CACHES=LOCMEM_CACHE)
class TwoFactorTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(username="totp_user", password="pass12345", role="finance")
        self.client.force_authenticate(user=self.user)

    def tearDown(self):
        cache.clear()

    def _call(self, method, url, data, client=None, at_time=T0):
        """Call the API with time.time fixed so TOTP steps are deterministic."""
        c = client or self.client
        with mock.patch("time.time", return_value=at_time):
            return getattr(c, method)(url, data, format="json")

    def test_setup_requires_authentication(self):
        anon = APIClient()
        r = self._call("post", reverse("totp-setup"), {}, client=anon)
        self.assertIn(r.status_code, (401, 403))

    def test_setup_enable_login_replay_and_disable(self):
        with mock.patch("time.time", return_value=T0):
            setup = self.client.post(reverse("totp-setup"), {}, format="json")
        self.assertEqual(setup.status_code, 200)
        self.assertTrue(setup.data["qr_data_url"].startswith("data:image/png;base64,"))
        secret = setup.data["secret"]
        self.user.refresh_from_db()
        self.assertFalse(self.user.totp_enabled)

        # Wrong code at the enable step. Pick one that differs from the real code.
        wrong_code = "111111" if at(secret) != "111111" else "222222"
        bad = self._call("post", reverse("totp-enable"), {"code": wrong_code}, at_time=T0)
        self.assertEqual(bad.status_code, 400)

        enable = self._call("post", reverse("totp-enable"), {"code": at(secret)}, at_time=T0)
        self.assertEqual(enable.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.totp_enabled)
        self.assertEqual(self.user.totp_last_used_step, T0 // 30)

        anon = APIClient()
        step1 = self._call(
            "post", reverse("login"), {"username": "totp_user", "password": "pass12345"}, client=anon
        )
        self.assertEqual(step1.status_code, 200)
        self.assertTrue(step1.data.get("mfa_required"))
        self.assertNotIn("token", step1.data)

        # The code used to enable is already burned: replay is refused at login.
        replay = self._call(
            "post",
            reverse("login"),
            {"username": "totp_user", "password": "pass12345", "totp_code": at(secret)},
            client=anon,
            at_time=T0,
        )
        self.assertEqual(replay.status_code, 400)
        self.assertTrue(replay.data.get("mfa_required"))

        wrong = self._call(
            "post",
            reverse("login"),
            {"username": "totp_user", "password": "pass12345", "totp_code": wrong_code},
            client=anon,
            at_time=T0 + 30,
        )
        self.assertEqual(wrong.status_code, 400)

        ok = self._call(
            "post",
            reverse("login"),
            {"username": "totp_user", "password": "pass12345", "totp_code": at(secret, 30)},
            client=anon,
            at_time=T0 + 30,
        )
        self.assertEqual(ok.status_code, 200)
        self.assertIn("token", ok.data)
        self.assertIn("refresh", ok.data)

        # Same next-step code again: replay refused.
        replay2 = self._call(
            "post",
            reverse("login"),
            {"username": "totp_user", "password": "pass12345", "totp_code": at(secret, 30)},
            client=anon,
            at_time=T0 + 30,
        )
        self.assertEqual(replay2.status_code, 400)

        # Disable needs password AND a fresh code.
        with mock.patch("time.time", return_value=T0 + 60):
            self.client.force_authenticate(user=self.user)
            wrong_pw = self.client.post(
                reverse("totp-disable"),
                {"password": "wrong", "code": at(secret, 60)},
                format="json",
            )
            self.assertEqual(wrong_pw.status_code, 400)
            # Failed password did not burn the code.
            disabled = self.client.post(
                reverse("totp-disable"),
                {"password": "pass12345", "code": at(secret, 60)},
                format="json",
            )
        self.assertEqual(disabled.status_code, 200)
        self.user.refresh_from_db()
        self.assertFalse(self.user.totp_enabled)
        self.assertEqual(self.user.totp_secret, "")

    def test_wrong_totp_codes_count_toward_lockout(self):
        with mock.patch("time.time", return_value=T0):
            setup = self.client.post(reverse("totp-setup"), {}, format="json")
        secret = setup.data["secret"]
        self._call("post", reverse("totp-enable"), {"code": at(secret)}, at_time=T0)

        anon = APIClient()
        wrong_code = "111111" if at(secret, 30) != "111111" else "222222"
        for _ in range(10):
            r = self._call(
                "post",
                reverse("login"),
                {"username": "totp_user", "password": "pass12345", "totp_code": wrong_code},
                client=anon,
                at_time=T0 + 30,
            )
            self.assertEqual(r.status_code, 400)
        blocked = self._call(
            "post",
            reverse("login"),
            {"username": "totp_user", "password": "pass12345", "totp_code": at(secret, 30)},
            client=anon,
            at_time=T0 + 30,
        )
        self.assertEqual(blocked.status_code, 429)

    def test_change_device_requires_current_code_and_keeps_old_until_confirmed(self):
        with mock.patch("time.time", return_value=T0):
            setup = self.client.post(reverse("totp-setup"), {}, format="json")
        old_secret = setup.data["secret"]
        self._call("post", reverse("totp-enable"), {"code": at(old_secret)}, at_time=T0)
        self.user.refresh_from_db()
        self.assertTrue(self.user.totp_enabled)

        # No current code: refused.
        denied = self._call("post", reverse("totp-setup"), {}, at_time=T0 + 30)
        self.assertEqual(denied.status_code, 400)

        # Replaying the burned enable code is refused too.
        replayed = self._call("post", reverse("totp-setup"), {"code": at(old_secret)}, at_time=T0)
        self.assertEqual(replayed.status_code, 400)

        # With a fresh current code: new QR, old secret still active.
        new_setup = self._call(
            "post", reverse("totp-setup"), {"code": at(old_secret, 30)}, at_time=T0 + 30
        )
        self.assertEqual(new_setup.status_code, 200)
        new_secret = new_setup.data["secret"]
        self.assertNotEqual(new_secret, old_secret)
        self.user.refresh_from_db()
        self.assertEqual(self.user.totp_secret, old_secret)
        self.assertTrue(self.user.totp_enabled)

        # Abandoning the change leaves the old device working.
        anon = APIClient()
        old_login = self._call(
            "post",
            reverse("login"),
            {"username": "totp_user", "password": "pass12345", "totp_code": at(old_secret, 60)},
            client=anon,
            at_time=T0 + 60,
        )
        self.assertEqual(old_login.status_code, 200)

        # Confirm with the new device code.
        enabled = self._call(
            "post", reverse("totp-enable"), {"code": at(new_secret, 90)}, at_time=T0 + 90
        )
        self.assertEqual(enabled.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.totp_secret, new_secret)
        self.assertEqual(self.user.totp_pending_secret, "")
        self.assertTrue(self.user.totp_enabled)

        # Old device no longer signs in; new device does.
        old_fail = self._call(
            "post",
            reverse("login"),
            {"username": "totp_user", "password": "pass12345", "totp_code": at(old_secret, 120)},
            client=APIClient(),
            at_time=T0 + 120,
        )
        self.assertEqual(old_fail.status_code, 400)
        new_ok = self._call(
            "post",
            reverse("login"),
            {"username": "totp_user", "password": "pass12345", "totp_code": at(new_secret, 120)},
            client=APIClient(),
            at_time=T0 + 120,
        )
        self.assertEqual(new_ok.status_code, 200)


@override_settings(CACHES=LOCMEM_CACHE)
class TokenRevocationTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.user = User.objects.create_user(username="rev_user", password="oldpass12345", role="sales")

    def tearDown(self):
        cache.clear()

    def _login(self, username="rev_user", password="oldpass12345"):
        res = self.client.post(
            reverse("login"), {"username": username, "password": password}, format="json"
        )
        self.assertEqual(res.status_code, 200)
        return res.data

    def _profile_status(self, token):
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        return c.get(reverse("profile")).status_code

    def test_password_change_revokes_access_and_refresh_tokens(self):
        tokens = self._login()
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['token']}")
        changed = c.put(
            reverse("profile-update"),
            {"current_password": "oldpass12345", "password": "newpass12345"},
            format="json",
        )
        self.assertEqual(changed.status_code, 200)

        self.assertIn(self._profile_status(tokens["token"]), (401, 403))
        refreshed = self.client.post(
            reverse("token-refresh"), {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, 401)

        # The new password signs in and gives working tokens.
        fresh = self._login(password="newpass12345")
        self.assertEqual(self._profile_status(fresh["token"]), 200)

    def test_profile_update_cannot_change_is_active(self):
        tokens = self._login()
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['token']}")
        c.put(reverse("profile-update"), {"is_active": False}, format="json")
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)

    def test_deactivation_revokes_tokens_and_they_stay_dead_after_reactivation(self):
        admin = User.objects.create_user(
            username="rev_admin", password="pass12345", role="admin", is_staff=True
        )
        tokens = self._login()

        ac = APIClient()
        ac.force_authenticate(user=admin)
        detail_url = reverse("user-detail", args=[self.user.id])

        off = ac.patch(detail_url, {"is_active": False}, format="json")
        self.assertEqual(off.status_code, 200)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)

        self.assertIn(self._profile_status(tokens["token"]), (401, 403))
        refreshed = self.client.post(
            reverse("token-refresh"), {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, 401)

        on = ac.patch(detail_url, {"is_active": True}, format="json")
        self.assertEqual(on.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)

        # Re-enabled account: old tokens are still revoked; a new login works.
        self.assertIn(self._profile_status(tokens["token"]), (401, 403))
        still_dead = self.client.post(
            reverse("token-refresh"), {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(still_dead.status_code, 401)
        fresh = self._login()
        self.assertEqual(self._profile_status(fresh["token"]), 200)

    def test_admin_password_reset_revokes_tokens(self):
        admin = User.objects.create_user(
            username="rev_admin2", password="pass12345", role="admin", is_staff=True
        )
        tokens = self._login()
        ac = APIClient()
        ac.force_authenticate(user=admin)
        r = ac.patch(
            reverse("user-detail", args=[self.user.id]),
            {"password": "resetpass12345"},
            format="json",
        )
        self.assertEqual(r.status_code, 200)
        self.assertIn(self._profile_status(tokens["token"]), (401, 403))
        refreshed = self.client.post(
            reverse("token-refresh"), {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, 401)


@override_settings(MEDIA_ROOT=tempfile.mkdtemp(prefix="nexivo-media-test-"), USE_X_ACCEL_REDIRECT=False)
class SignedMediaTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        root = Path(settings.MEDIA_ROOT)
        (root / "avatars").mkdir(parents=True, exist_ok=True)
        (root / "avatars" / "a.png").write_bytes(PNG_1PX)

    def test_signed_url_serves_file(self):
        from apps.core.media import signed_media_url

        res = self.client.get(signed_media_url("avatars/a.png"))
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res["X-Content-Type-Options"], "nosniff")

    def test_missing_or_bad_token_is_404(self):
        self.assertEqual(self.client.get("/api/v1/files/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/files/?t=bad").status_code, 404)

    def test_expired_url_is_404(self):
        from apps.core.media import signed_media_url

        self.assertEqual(self.client.get(signed_media_url("avatars/a.png", max_age=-10)).status_code, 404)

    def test_path_outside_media_root_is_404(self):
        from apps.core.media import signed_media_url

        self.assertEqual(self.client.get(signed_media_url("../../manage.py")).status_code, 404)
