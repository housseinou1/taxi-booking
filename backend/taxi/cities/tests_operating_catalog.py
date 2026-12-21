"""Operational city catalog: approved locations, no deletes, CEO-only activation."""

from django.contrib.auth.models import Group
from django.test import TestCase
from rest_framework.test import APIClient

from authapp.models import User
from cities.models import City, Region
from cities.operating_catalog import APPROVED_OPERATING_CITIES, select_operational_cities

APPROVED_NAMES = [row["name"] for row in APPROVED_OPERATING_CITIES]


def _staff(email, group_name):
    user = User.objects.create_user(email=email, password="pw", is_staff=True)
    user.groups.add(Group.objects.get_or_create(name=group_name)[0])
    return user


class OperationalCatalogTests(TestCase):
    def test_operating_list_keeps_one_row_per_approved_city_and_hides_borough_names(self):
        """After the permanent merge, each place has one city id.

        Borough names may still exist as administrative subdivisions under
        Nouakchott, but they must never appear as separate operating cities.
        Smaller towns stay in the registry without entering the operating list.
        """
        atar = City.objects.get(name="Atar", region__name="Adrar")
        capital = City.objects.get(name="Nouakchott", region__name="Nouakchott")
        town = City.objects.filter(name__iexact="Chinguetti").first()
        # A differently named borough row still collapses to Nouakchott.
        nkc = Region.objects.get(name="Nouakchott")
        City.objects.get_or_create(
            name="Nouakchott Nord",
            region=nkc,
            defaults={"normalized_name": "nouakchott nord"},
        )

        before = City.objects.count()
        selected = select_operational_cities(City.objects.select_related("region"))
        self.assertEqual(City.objects.count(), before)

        by_name = {row["operating_name"]: row for row in selected}
        self.assertEqual(len(by_name), len(selected))
        self.assertLessEqual(len(selected), len(APPROVED_NAMES))
        self.assertTrue(set(by_name).issubset(set(APPROVED_NAMES)))
        self.assertEqual(by_name["Atar"]["city"].pk, atar.pk)
        self.assertEqual(by_name["Atar"]["hidden_duplicate_ids"], [])
        self.assertEqual(by_name["Nouakchott"]["city"].pk, capital.pk)
        self.assertNotIn("Nouakchott Nord", by_name)
        if town is not None:
            self.assertNotIn(town.name, by_name)

    def test_management_and_public_lists_include_the_approved_locations(self):
        selected = select_operational_cities(City.objects.select_related("region"))
        names = [row["operating_name"] for row in selected]
        self.assertEqual(names, APPROVED_NAMES)
        self.assertEqual(len(names), len(set(names)))
        self.assertIn("Toulel", names)
        # Historical rows remain in the DB, but lists expose only the approved set.
        self.assertGreaterEqual(City.objects.count(), 50)

        ceo = _staff("ceo-list@test.local", "CEO")
        client = APIClient()
        client.force_authenticate(user=ceo)
        registry = client.get("/cities/management/")
        self.assertEqual(registry.status_code, 200)
        self.assertEqual(registry.data["count"], len(APPROVED_NAMES))
        registry_names = [row["name"] for row in registry.data["cities"]]
        self.assertEqual(sorted(registry_names), sorted(APPROVED_NAMES))
        self.assertIn("Toulel", registry_names)
        self.assertNotIn("Ouadane", registry_names)
        self.assertNotIn("Boutilimit", registry_names)

        # Inactive filter must not resurrect unauthorized towns.
        inactive = client.get("/cities/management/", {"status": "inactive"})
        self.assertEqual(inactive.status_code, 200)
        inactive_names = [row["name"] for row in inactive.data["cities"]]
        self.assertTrue(set(inactive_names).issubset(set(APPROVED_NAMES)))
        self.assertNotIn("Ouadane", inactive_names)

        public = client.get("/cities/")
        public_names = [city["name"] for region in public.data for city in region["cities"]]
        self.assertIn("Toulel", public_names)
        self.assertTrue(set(public_names).issubset(set(APPROVED_NAMES)))
        self.assertNotIn("Ouadane", public_names)
        self.assertNotIn("Boutilimit", public_names)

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

    def test_toulel_is_the_operational_village(self):
        from cities.models import CityPricingProfile, CityProfile, CityServiceArea, CityServiceConfig
        from locations.toulel_geography import TOULEL_LATITUDE, TOULEL_LONGITUDE, TOULEL_RADIUS_KM

        selected = select_operational_cities(City.objects.select_related("region"))
        row = next(item for item in selected if item["operating_name"] == "Toulel")
        self.assertEqual(row["place_kind"], "village")
        self.assertEqual(row["operating_region"], "Gorgol")
        city = row["city"]
        self.assertTrue(city.is_active)
        self.assertAlmostEqual(city.latitude, TOULEL_LATITUDE, places=4)
        self.assertAlmostEqual(city.longitude, TOULEL_LONGITUDE, places=4)
        self.assertTrue(CityProfile.objects.get(city=city).is_live)
        self.assertTrue(
            CityServiceConfig.objects.filter(
                city=city, service="rider", category="standard", is_active=True
            ).exists()
        )
        self.assertTrue(
            CityServiceConfig.objects.filter(
                city=city, service="driver", category="registration", is_active=True
            ).exists()
        )
        self.assertTrue(
            CityServiceConfig.objects.filter(
                city=city, service="delivery", category="parcel", is_active=True
            ).exists()
        )
        area = CityServiceArea.objects.get(city=city, name="Toulel village")
        self.assertEqual(area.radius_km, TOULEL_RADIUS_KM)
        self.assertTrue(area.contains(TOULEL_LATITUDE, TOULEL_LONGITUDE))
        self.assertFalse(area.contains(15.5101, -12.851))
        pricing = CityPricingProfile.objects.filter(city=city).first()
        if pricing is not None:
            self.assertFalse(pricing.is_active)
        kiffa = next(item for item in selected if item["operating_name"] == "Kiffa")
        self.assertTrue(kiffa["city"].is_active)
        self.assertTrue(CityProfile.objects.get(city=kiffa["city"]).is_live)
