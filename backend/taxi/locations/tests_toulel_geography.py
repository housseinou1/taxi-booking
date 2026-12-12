from django.test import TestCase

from cities.models import haversine_km
from locations.models import City as LocationCity
from locations.toulel_geography import (
    TOULEL_LATITUDE,
    TOULEL_LONGITUDE,
    TOULEL_RADIUS_KM,
    coordinates_need_correction,
)


class ToulelGeographyTests(TestCase):
    def test_published_centre_is_not_the_retired_pin(self):
        self.assertTrue(coordinates_need_correction(15.485, -12.82))
        self.assertTrue(coordinates_need_correction(None, None))
        self.assertFalse(coordinates_need_correction(TOULEL_LATITUDE, TOULEL_LONGITUDE))
        self.assertGreater(
            haversine_km(TOULEL_LATITUDE, TOULEL_LONGITUDE, 15.485, -12.82),
            15,
        )

    def test_village_radius_covers_the_centre_and_not_maghama(self):
        self.assertLess(
            haversine_km(TOULEL_LATITUDE, TOULEL_LONGITUDE, TOULEL_LATITUDE, TOULEL_LONGITUDE),
            0.01,
        )
        self.assertGreater(
            haversine_km(TOULEL_LATITUDE, TOULEL_LONGITUDE, 15.5101, -12.851),
            TOULEL_RADIUS_KM,
        )

    def test_location_row_is_active_on_the_published_centre(self):
        city = LocationCity.objects.filter(name="Toulel", region__name="Gorgol").first()
        self.assertIsNotNone(city)
        self.assertTrue(city.is_active)
        self.assertAlmostEqual(city.latitude, TOULEL_LATITUDE, places=4)
        self.assertAlmostEqual(city.longitude, TOULEL_LONGITUDE, places=4)
