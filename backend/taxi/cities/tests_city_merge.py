"""Permanent duplicate merge, unique identity and LIVE activation."""

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db import IntegrityError, transaction
from django.test import TestCase
from rest_framework.test import APIClient

from .city_merge import merge_city_into, run_permanent_city_correction
from .models import City, CityAlias, CityProfile, CitySubdivision, Region
from .operating_catalog import select_operational_cities
from .services import (
    SERVICE_DELIVERY,
    SERVICE_DRIVER,
    SERVICE_RIDER,
    duplicate_city_groups,
    ensure_city,
    find_city,
    normalize_name,
    service_available,
)


User = get_user_model()


def _user(email, *, is_staff=False, is_superuser=False, city=None, user_type="rider"):
    return User.objects.create_user(
        email=email,
        password="pw",
        is_staff=is_staff,
        is_superuser=is_superuser,
        user_type=user_type,
        city=city,
    )


class PermanentCityMergeTests(TestCase):
    def setUp(self):
        self.ceo = _user("ceo-merge@yala.test", is_staff=True, is_superuser=True, user_type="admin")
        group, _ = Group.objects.get_or_create(name="CEO")
        self.ceo.groups.add(group)
        self.client = APIClient()

    def test_merge_remaps_users_keeps_an_alias_and_deletes_the_duplicate(self):
        canonical, _ = ensure_city(name="Atar", region_name="Adrar")
        legacy_region = Region.objects.create(name="Atar Legacy")
        duplicate = City.objects.create(
            region=legacy_region,
            name="Atar Town",
            name_fr="Atar",
            is_active=False,
        )
        rider = _user("rider-atar@yala.test", city=duplicate)
        report = merge_city_into(canonical, duplicate, actor=self.ceo)
        self.assertTrue(report["merged"])
        rider.refresh_from_db()
        self.assertEqual(rider.city_id, canonical.pk)
        self.assertFalse(City.objects.filter(pk=duplicate.pk).exists())
        self.assertTrue(
            CityAlias.objects.filter(
                city=canonical, normalized_name=normalize_name("Atar Town")
            ).exists()
        )

    def test_normalized_name_constraint_blocks_a_second_row_for_the_same_place(self):
        ensure_city(name="Rosso", region_name="Trarza")
        other = Region.objects.create(name="Other")
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                City.objects.create(region=other, name="Rosso")

    def test_permanent_correction_activates_all_operating_cities_live(self):
        report = run_permanent_city_correction(actor=self.ceo)
        self.assertEqual(duplicate_city_groups(), {})
        self.assertEqual(report["remaining_duplicates"], {})
        selected = select_operational_cities(City.objects.select_related("region"))
        self.assertEqual(len(selected), 14)
        preferred = {
            "Aïoun",
            "Akjoujt",
            "Aleg",
            "Atar",
            "Kaédi",
            "Kiffa",
            "Néma",
            "Nouadhibou",
            "Nouakchott",
            "Rosso",
            "Sélibaby",
            "Tidjikja",
            "Zouérat",
            "Toulel",
        }
        for row in selected:
            city = row["city"]
            profile = CityProfile.objects.get(city=city)
            self.assertTrue(city.is_active, city.name)
            self.assertTrue(profile.is_live, city.name)
            self.assertTrue(profile.code, city.name)
            self.assertEqual(row["hidden_duplicate_ids"], [])
            self.assertTrue(service_available(city, SERVICE_RIDER), city.name)
            self.assertTrue(service_available(city, SERVICE_DRIVER), city.name)
            self.assertTrue(service_available(city, SERVICE_DELIVERY), city.name)
        self.assertTrue(preferred.issubset({row["city"].name for row in selected}))
        capital = City.objects.get(normalized_name="nouakchott")
        groups = set(
            CitySubdivision.objects.filter(city=capital).values_list("group_name", flat=True)
        )
        self.assertEqual(
            groups,
            {"Nouakchott Nord", "Nouakchott Ouest", "Nouakchott Sud"},
        )

    def test_archive_non_approved_cities_keeps_records_and_hides_from_public(self):
        from cities.city_merge import archive_non_approved_cities, run_permanent_city_correction
        from cities.services import ensure_city

        run_permanent_city_correction(actor=self.ceo)
        small, _ = ensure_city(name="Ouadane", region_name="Adrar")
        small.is_active = True
        small.save(update_fields=["is_active"])
        report = archive_non_approved_cities(actor=self.ceo)
        small.refresh_from_db()
        self.assertFalse(small.is_active)
        self.assertTrue(City.objects.filter(pk=small.pk).exists())
        self.assertGreaterEqual(report["archived_count"], 1)
        self.assertEqual(len(report["kept"]), 14)
        public = self.client.get("/cities/")
        self.assertEqual(public.status_code, 200)
        names = []
        for region in public.data:
            names.extend(city["name"] for city in region.get("cities") or [])
        self.assertNotIn("Ouadane", names)
        self.assertIn("Nouakchott", names)
        self.assertIn("Toulel", names)

    def test_ceo_post_merge_is_idempotent_when_clean(self):
        run_permanent_city_correction(actor=self.ceo)
        self.client.force_authenticate(user=self.ceo)
        response = self.client.post("/cities/management/duplicates/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["ok"])
        self.assertEqual(response.data["remaining"], {})

    def test_find_city_resolves_a_kept_alias(self):
        canonical, _ = ensure_city(name="Kaédi", region_name="Gorgol")
        CityAlias.objects.get_or_create(
            city=canonical,
            normalized_name="kaedi",
            defaults={"name": "Kaedi"},
        )
        found, matches = find_city("Kaedi")
        self.assertEqual(found.pk, canonical.pk)
        self.assertEqual(len(matches), 1)
