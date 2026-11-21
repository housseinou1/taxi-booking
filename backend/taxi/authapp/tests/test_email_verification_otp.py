"""Email OTP verification tests (CEO pivot: SMS → email for registration).

Mirrors the phone-verification security model: 6-digit code, hashed storage,
10-minute expiry, 5 attempts, 60-second resend throttle, honest delivery
failures, and automatic email_verified updates. Email OTP is now the primary
account-verification channel; phone verification remains separate and
unchanged.
"""

from unittest.mock import patch

from django.contrib.auth.hashers import make_password
from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from authapp.models import EmailVerificationCode, User
from authapp.tests.test_registration_resume import (
    _driver_payload,
    _make_operational_city,
)


@override_settings(DEBUG=False)
class EmailVerificationOtpTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.city = _make_operational_city()

    def _register(self, **overrides):
        return self.client.post(
            "/auth/register/",
            data=_driver_payload(self.city, **overrides),
            format="multipart",
            HTTP_X_APP_TYPE="driver",
        )

    def _login(self, email="driver@example.com"):
        return self.client.post(
            "/auth/login/",
            {"email": email, "password": "StrongPass123!"},
            format="json",
        )

    def _auth(self):
        token = self._login().data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def _request_code(self):
        return self.client.post("/auth/email/request-code/", {}, format="json")

    def _verify(self, code):
        return self.client.post("/auth/email/verify-code/", {"code": code}, format="json")

    def _user(self):
        return User.objects.get(email="driver@example.com")

    def _plain_code(self, user, plain="123456"):
        v = EmailVerificationCode.objects.filter(user=user).first()
        v.code_hash = make_password(plain)
        v.save()
        return v

    def test_registration_auto_sends_email_otp(self):
        resp = self._register()
        self.assertEqual(resp.status_code, 201)
        self.assertTrue(resp.data["email_code_sent"])
        self.assertFalse(resp.data["email_verified"])
        self.assertEqual(resp.data["next_step"], "sign_in_and_verify_email")
        user = self._user()
        code = EmailVerificationCode.objects.get(user=user)
        self.assertIsNone(code.consumed_at)
        self.assertEqual(len(mail.outbox), 1)
        self.assertNotIn(code.code_hash, mail.outbox[0].body)

    def test_email_otp_trilingual(self):
        self._register()
        body = mail.outbox[0].body
        self.assertIn("vérification", body)
        self.assertIn("رمز", body)
        self.assertIn("expires in 10 minutes", body)

    def test_request_and_verify_code(self):
        self._register()
        self._auth()
        self.assertEqual(self._verify("000000").status_code, 400)
        user = self._user()
        self._plain_code(user, "654321")
        resp = self._verify("654321")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["email_verified"])
        user.refresh_from_db()
        self.assertTrue(user.email_verified)

    def test_incorrect_attempts_limited_to_five(self):
        self._register()
        self._auth()
        user = self._user()
        self._plain_code(user, "999999")
        for _ in range(5):
            self.assertEqual(self._verify("111111").status_code, 400)
        code = EmailVerificationCode.objects.get(user=user)
        self.assertFalse(code.is_active)
        self.assertEqual(self._verify("999999").status_code, 400)

    def test_expired_code_rejected(self):
        self._register()
        self._auth()
        user = self._user()
        code = self._plain_code(user, "246810")
        code.expires_at = timezone.now()
        code.save()
        self.assertEqual(self._verify("246810").status_code, 400)

    def test_resend_throttle_60_seconds(self):
        self._register()
        self._auth()
        self.assertEqual(self._request_code().status_code, 429)

    def test_resend_after_cooldown_issues_new_code(self):
        self._register()
        self._auth()
        user = self._user()
        cache.delete(f"email-verification:{user.pk}")
        resp = self._request_code()
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(
            EmailVerificationCode.objects.filter(
                user=user, consumed_at__isnull=True
            ).count(),
            1,
        )

    def test_delivery_failure_returns_503(self):
        self._register()
        self._auth()
        user = self._user()
        cache.delete(f"email-verification:{user.pk}")
        with patch("authapp.email_views.send_mail", side_effect=RuntimeError("smtp down")):
            resp = self._request_code()
        self.assertEqual(resp.status_code, 503)
        self.assertTrue(resp.data["email_failed"])

    def test_unverified_user_can_login_and_resume(self):
        self._register()
        resp = self._login()
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["onboarding"]["resume_step"], "verify_email")
        self.assertFalse(resp.data["onboarding"]["email_verified"])

    def test_registration_continues_when_email_fails(self):
        with patch("authapp.email_views.send_mail", side_effect=RuntimeError("smtp down")):
            resp = self._register()
        self.assertEqual(resp.status_code, 201)
        self.assertFalse(resp.data["email_code_sent"])
        self.assertTrue(User.objects.filter(email="driver@example.com").exists())

    def test_code_not_in_response(self):
        self._register()
        self._auth()
        user = self._user()
        cache.delete(f"email-verification:{user.pk}")
        resp = self._request_code()
        self.assertNotIn("debug_code", resp.data)
        self.assertNotIn("code", resp.data)

    def test_verify_requires_auth(self):
        resp = self.client.post(
            "/auth/email/verify-code/", {"code": "123456"}, format="json"
        )
        self.assertEqual(resp.status_code, 401)

    def test_email_verify_does_not_touch_phone_status(self):
        self._register()
        self._auth()
        user = self._user()
        self._plain_code(user, "112233")
        self._verify("112233")
        user.refresh_from_db()
        self.assertTrue(user.email_verified)
        self.assertFalse(user.is_phone_verified)


@override_settings(DEBUG=False, YALA_SMS_PROVIDER="")
class PhoneEndpointEmailBridgeTests(APITestCase):
    """The installed Driver app calls /auth/phone/* — with SMS unconfigured
    those endpoints must deliver the code by email instead, and verifying an
    email code through that endpoint sets email_verified (never phone)."""

    def setUp(self):
        cache.clear()
        self.city = _make_operational_city()

    def _register_and_auth(self):
        self.client.post(
            "/auth/register/",
            data=_driver_payload(self.city),
            format="multipart",
            HTTP_X_APP_TYPE="driver",
        )
        token = self.client.post(
            "/auth/login/",
            {"email": "driver@example.com", "password": "StrongPass123!"},
            format="json",
        ).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        return User.objects.get(email="driver@example.com")

    def test_request_code_falls_back_to_email(self):
        user = self._register_and_auth()
        cache.delete(f"phone-verification:{user.pk}")
        cache.delete(f"email-verification:{user.pk}")
        resp = self.client.post("/auth/phone/request-code/", {})
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data["delivered_via"], "email")
        self.assertTrue(
            EmailVerificationCode.objects.filter(
                user=user, consumed_at__isnull=True
            ).exists()
        )
        self.assertEqual(len(mail.outbox), 2)  # registration OTP + this resend

    def test_verify_email_code_via_phone_endpoint(self):
        user = self._register_and_auth()
        code_row = EmailVerificationCode.objects.filter(user=user).first()
        code_row.code_hash = make_password("777444")
        code_row.save()
        resp = self.client.post("/auth/phone/verify/", {"code": "777444"}, format="json")
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data["email_verified"])
        user.refresh_from_db()
        self.assertTrue(user.email_verified)
        self.assertIsNone(user.phone_verified_at)  # email path never marks phone

    def test_both_failed_returns_503(self):
        user = self._register_and_auth()
        cache.delete(f"phone-verification:{user.pk}")
        cache.delete(f"email-verification:{user.pk}")
        with patch("authapp.email_views.send_mail", side_effect=RuntimeError("smtp down")):
            resp = self.client.post("/auth/phone/request-code/", {})
        self.assertEqual(resp.status_code, 503)
        self.assertTrue(resp.data["sms_failed"])
        self.assertTrue(resp.data["email_failed"])
