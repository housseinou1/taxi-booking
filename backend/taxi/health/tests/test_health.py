from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient


class HealthEndpointTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_liveness(self):
        response = self.client.get("/api/health/live/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "ok")

    def test_readiness(self):
        response = self.client.get("/api/health/ready/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "ok")

    def test_health_alias(self):
        response = self.client.get("/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["status"], "ok")


_APP_VERSION_SETTINGS = {
    "YALA_APP_MIN_VERSIONS": {"rider": "1.0.0", "driver": "1.0.0", "delivery": "1.0.0"},
    "YALA_APP_LATEST_VERSIONS": {"rider": "1.4.2", "driver": "1.4.1", "delivery": "1.1.7"},
    "YALA_APP_LATEST_BUILDS": {"rider": 43, "driver": 57, "delivery": 17},
    "YALA_APP_UPDATE_SEVERITY": {"rider": "normal", "driver": "normal", "delivery": "normal"},
    "YALA_APP_UPDATE_NOTES": {
        "rider": {"en": "Bug fixes and improvements."},
        "driver": {},
        "delivery": {},
    },
}


@override_settings(**_APP_VERSION_SETTINGS)
class AppVersionEndpointTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        # _app_release_meta is cached for 60 s; clear so override_settings applies.
        cache.clear()

    def test_missing_app_is_rejected(self):
        response = self.client.get("/api/health/app-version/")
        self.assertEqual(response.status_code, 400)

    def test_unknown_app_is_rejected(self):
        response = self.client.get("/api/health/app-version/?app=merchant")
        self.assertEqual(response.status_code, 400)

    def test_current_version_reports_no_update(self):
        response = self.client.get(
            "/api/health/app-version/?app=rider&platform=android&version=1.4.2&build=43"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["app"], "rider")
        self.assertEqual(response.data["latest_version"], "1.4.2")
        self.assertFalse(response.data["update_available"])
        self.assertFalse(response.data["update_required"])
        self.assertEqual(response.data["severity"], "none")
        self.assertEqual(
            response.data["store_url"],
            "https://play.google.com/store/apps/details?id=com.yala.rider.mr",
        )

    def test_older_version_reports_normal_update(self):
        response = self.client.get(
            "/api/health/app-version/?app=rider&platform=android&version=1.3.0"
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["update_available"])
        self.assertFalse(response.data["update_required"])
        self.assertEqual(response.data["severity"], "normal")
        self.assertEqual(response.data["notes"]["en"], "Bug fixes and improvements.")

    def test_below_min_version_is_required_even_when_severity_normal(self):
        response = self.client.get(
            "/api/health/app-version/?app=driver&platform=android&version=0.9.9"
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["update_available"])
        self.assertTrue(response.data["update_required"])
        self.assertEqual(response.data["severity"], "critical")

    @override_settings(
        YALA_APP_UPDATE_SEVERITY={"rider": "critical", "driver": "normal", "delivery": "normal"}
    )
    def test_critical_severity_makes_latest_mandatory(self):
        response = self.client.get(
            "/api/health/app-version/?app=rider&platform=android&version=1.4.1"
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["update_available"])
        self.assertTrue(response.data["update_required"])
        self.assertEqual(response.data["severity"], "critical")

    def test_android_and_ios_keep_their_own_published_versions(self):
        android = self.client.get(
            "/api/health/app-version/?app=delivery&platform=android&version=1.1.7"
        )
        ios = self.client.get(
            "/api/health/app-version/?app=delivery&platform=ios&version=1.0.3"
        )
        self.assertEqual(android.data["latest_version"], "1.1.7")
        self.assertEqual(ios.data["latest_version"], "1.0.3")
        self.assertFalse(android.data["update_available"])
        self.assertFalse(ios.data["update_available"])
        newer_ios = self.client.get(
            "/api/health/app-version/?app=delivery&platform=ios&version=1.0.4"
        )
        self.assertFalse(newer_ios.data["update_available"])
        self.assertNotEqual(android.data["latest_version"], ios.data["latest_version"])

    def test_ios_platform_resolves_app_store_url(self):
        response = self.client.get(
            "/api/health/app-version/?app=delivery&platform=ios&version=1.1.7"
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["update_available"])
        self.assertEqual(
            response.data["store_url"],
            "https://apps.apple.com/us/app/yala-delivery-mauritania/id6841044720",
        )

    def test_no_installed_version_never_blocks(self):
        response = self.client.get("/api/health/app-version/?app=rider")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["update_required"])

    def test_health_prefix_alias(self):
        response = self.client.get("/health/app-version/?app=rider&version=1.4.2")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["app"], "rider")
