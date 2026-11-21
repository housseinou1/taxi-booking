"""Operational city catalog: 13 cities, no deletes, CEO-only activation."""

from django.contrib.auth.models import Group
from django.test import TestCase
from rest_framework.test import APIClient

from authapp.models import User
from cities.models import City, Region
from cities.operating_catalog import APPROVED_OPERATING_CITIES, select_operational_cities
from cities.services import list_cities

APPROVED_NAMES = [row["name"] for row in APPROVED_OPERATING_CITIES]


def _staff(email, group_name):
    user = User.objects.create_user(email=email, password="pw", is_staff=True)
    user.groups.add(Group.objects.get_or_create(name=group_name)[0])
    return user


class OperationalCatalogTests(TestCase):
    def test_duplicates_towns_and_boroughs_stay_stored_but_leave_the_operating_list(self):
        atar = City.objects.get(name="Atar", region__name="Adrar")
        legacy_region, _ = Region.objects.get_or_create(name="Atar", defaults={"name_fr": "Atar"})
        legacy, _ = City.objects.get_or_create(name="Atar", region=legacy_region)
        User.objects.create_user(
            email="atar-rider@test.local",
            password="pw",
            user_type="rider",
            city=legacy,
        )
        nkc = Region.objects.get(name="Nouakchott")
        City.objects.get_or_create(name="Nouakchott Nord", region=nkc)
        capital = City.objects.get(name="Nouakchott", region__name="Nouakchott")
        town = City.objects.filter(name__iexact="Chinguetti").first()

        before = City.objects.count()
        selected = select_operational_cities(City.objects.select_related("region"))
        self.assertEqual(City.objects.count(), before)
        self.assertTrue(City.objects.filter(pk=legacy.pk).exists())
        self.assertTrue(City.objects.filter(pk=atar.pk).exists())

        by_name = {row["operating_name"]: row for row in selected}
        self.assertEqual(len(by_name), len(selected))
        self.assertLessEqual(len(selected), 13)
        self.assertTrue(set(by_name).issubset(set(APPROVED_NAMES)))
        self.assertEqual(by_name["Atar"]["city"].pk, legacy.pk)
        self.assertIn(atar.pk, by_name["Atar"]["hidden_duplicate_ids"])
        self.assertEqual(by_name["Nouakchott"]["city"].pk, capital.pk)
        self.assertIn("Nouakchott Nord", City.objects.values_list("name", flat=True))
        self.assertNotIn("Nouakchott Nord", by_name)
        if town is not None:
            self.assertNotIn(town.name, by_name)

    def test_management_and_public_lists_default_to_the_thirteen_cities(self):
        rows = list_cities()
        names = [row["name"] for row in rows]
        self.assertEqual(len(names), len(set(names)))
        self.assertLessEqual(len(names), 13)
        self.assertIn("Atar", names)
        self.assertIn("Aioun", names)
        self.assertTrue(all(name in APPROVED_NAMES for name in names))
        self.assertGreaterEqual(City.objects.count(), 60)

        ceo = _staff("ceo-list@test.local", "CEO")
        client = APIClient()
        client.force_authenticate(user=ceo)
        operational = client.get("/cities/management/")
        self.assertEqual(operational.status_code, 200)
        self.assertEqual(operational.data["scope"], "operational")
        self.assertLessEqual(operational.data["count"], 13)
        self.assertGreaterEqual(operational.data["registry_count"], 60)
        self.assertGreater(operational.data["preserved_count"], 0)

        registry = client.get("/cities/management/?scope=registry")
        self.assertGreaterEqual(registry.data["count"], 60)

        public = client.get("/cities/")
        public_names = [city["name"] for region in public.data for city in region["cities"]]
        self.assertEqual(len(public_names), len(set(public_names)))
        self.assertLessEqual(len(public_names), 13)
        full = client.get("/cities/?scope=registry")
        full_count = sum(len(region["cities"]) for region in full.data)
        self.assertGreater(full_count, len(public_names))

    def test_only_the_ceo_can_activate_a_city(self):
        city = City.objects.get(name="Kiffa", region__name="Assaba")
        city.is_active = False
        city.save(update_fields=["is_active"])
        ceo = _staff("ceo-city@test.local", "CEO")
        manager = _staff("ops-city@test.local", "Operations Manager")
        client = APIClient()

        client.force_authenticate(user=manager)
        denied = client.post(f"/cities/management/{city.pk}/activate/", {}, format="json")
        self.assertEqual(denied.status_code, 403)
        city.refresh_from_db()
        self.assertFalse(city.is_active)

        client.force_authenticate(user=ceo)
        allowed = client.post(f"/cities/management/{city.pk}/activate/", {}, format="json")
        self.assertEqual(allowed.status_code, 200)
        city.refresh_from_db()
        self.assertTrue(city.is_active)

    def test_editing_city_information_does_not_activate_it(self):
        city = City.objects.get(name="Aleg", region__name="Brakna")
        city.is_active = False
        city.save(update_fields=["is_active"])
        ceo = _staff("ceo-edit@test.local", "CEO")
        client = APIClient()
        client.force_authenticate(user=ceo)
        response = client.patch(
            f"/cities/management/{city.pk}/",
            {"name_fr": "Aleg", "is_active": True, "is_live": True},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        city.refresh_from_db()
        self.assertFalse(city.is_active)
        self.assertEqual(city.name_fr, "Aleg")
