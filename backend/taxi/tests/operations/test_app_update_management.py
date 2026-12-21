"""Application update management (system admin) tests."""

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase
from rest_framework.test import APIClient

from operations.models import PlatformSetting
from operations.system_admin_service import (
    build_app_update_matrix,
    update_app_release,
)

User = get_user_model()


class AppUpdateMatrixTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        ceo_group, _ = Group.objects.get_or_create(name="CEO")
        sysadmin_group, _ = Group.objects.get_or_create(name="Platform Admin")
        self.ceo = User.objects.create_user(
            email="ceo-updates@test.local", password="testpass123", is_staff=True
        )
        self.ceo.groups.add(ceo_group, sysadmin_group)
        self.sysadmin = User.objects.create_user(
            email="sysadmin-updates@test.local", password="testpass123", is_staff=True
        )
        self.sysadmin.groups.add(sysadmin_group)
        self.rider_user = User.objects.create_user(
            email="rider@test.local", password="testpass123"
        )

    def test_matrix_returns_six_slots(self):
        matrix = build_app_update_matrix()
        self.assertEqual(len(matrix["rows"]), 6)
        apps = {row["app"] for row in matrix["rows"]}
        platforms = {row["platform"] for row in matrix["rows"]}
        self.assertEqual(apps, {"rider", "driver", "delivery"})
        self.assertEqual(platforms, {"android", "ios"})
        for row in matrix["rows"]:
            self.assertIn("resolved", row)
            self.assertIn("env", row)
            self.assertTrue(row["store_url"].startswith("https://"))

    def test_update_writes_platform_override(self):
        result = update_app_release(
            self.sysadmin,
            "rider",
            "android",
            {
                "latest_version": "1.4.3",
                "latest_build": 44,
                "severity": "important",
                "release_date": "2026-12-20",
                "notes": {"en": "Bug fixes", "fr": "Correctifs", "ar": "إصلاحات"},
            },
        )
        self.assertEqual(result["status"], "applied")
        raw = PlatformSetting.get_value("app_release_meta")
        slot = raw["rider"]["platforms"]["android"]
        self.assertEqual(slot["latest_version"], "1.4.3")
        self.assertEqual(slot["severity"], "important")
        self.assertEqual(slot["notes"]["fr"], "Correctifs")
        self.assertEqual(slot["release_date"], "2026-12-20")
        self.assertEqual(slot["updated_by"], self.sysadmin.email)
        # ios slot untouched
        self.assertNotIn("ios", raw["rider"]["platforms"])

    def test_latest_cannot_be_below_min(self):
        with self.assertRaises(ValueError):
            update_app_release(
                self.sysadmin,
                "driver",
                "android",
                {"latest_version": "1.0.0", "min_version": "2.0.0"},
            )

    def test_mandatory_requires_ceo(self):
        with self.assertRaises(ValueError) as ctx:
            update_app_release(
                self.sysadmin,
                "driver",
                "android",
                {
                    "severity": "critical",
                    "latest_version": "1.5.0",
                    "release_date": "2026-12-20",
                },
            )
        self.assertIn("CEO", str(ctx.exception))

    def test_ceo_can_set_mandatory(self):
        result = update_app_release(
            self.ceo,
            "driver",
            "android",
            {
                "severity": "critical",
                "latest_version": "1.5.0",
                "release_date": "2026-12-20",
            },
        )
        self.assertEqual(result["value"]["severity"], "critical")

    def test_mandatory_requires_version_or_date(self):
        with self.assertRaises(ValueError):
            update_app_release(
                self.ceo,
                "rider",
                "ios",
                {"severity": "critical"},
            )

    def test_invalid_app_platform_rejected(self):
        with self.assertRaises(ValueError):
            update_app_release(self.ceo, "admin", "android", {"latest_version": "2.0.0"})
        with self.assertRaises(ValueError):
            update_app_release(self.ceo, "rider", "windows", {"latest_version": "2.0.0"})

    def test_get_endpoint_requires_system_admin(self):
        response = self.client.get("/operations/admin/system/app-updates/")
        self.assertIn(response.status_code, (401, 403))
        self.client.force_authenticate(user=self.rider_user)
        response = self.client.get("/operations/admin/system/app-updates/")
        self.assertEqual(response.status_code, 403)
        self.client.force_authenticate(user=self.sysadmin)
        response = self.client.get("/operations/admin/system/app-updates/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["rows"]), 6)

    def test_patch_endpoint_rejects_mandatory_for_non_ceo(self):
        self.client.force_authenticate(user=self.sysadmin)
        response = self.client.patch(
            "/operations/admin/system/app-updates/",
            {
                "app": "rider",
                "platform": "ios",
                "severity": "critical",
                "latest_version": "2.0.0",
                "release_date": "2026-12-20",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_patch_endpoint_applies_for_admin(self):
        self.client.force_authenticate(user=self.sysadmin)
        response = self.client.patch(
            "/operations/admin/system/app-updates/",
            {
                "app": "delivery",
                "platform": "android",
                "latest_version": "1.1.8",
                "severity": "normal",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["value"]["latest_version"], "1.1.8")
