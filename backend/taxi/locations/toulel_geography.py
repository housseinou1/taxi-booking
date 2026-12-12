"""Published geography for Toulel, a village in Gorgol, Mauritania.

The commune reference point is 15°20′15″N, 12°49′28″W. French and English
Wikipedia, GeoNames 2375806 and Mindat 2375806 all sit within about 300 metres
of that point. The earlier in-app pin at 15.485, -12.820 is about 16 km north,
near Maghama, and is not the village.

The rural commune covers 317 km². A 10 km radius is the circle of that area
around the published centre. It is not a surveyed polygon of the commune line.
"""

TOULEL_LATITUDE = 15.33750
TOULEL_LONGITUDE = -12.82444
TOULEL_RADIUS_KM = 10.0
TOULEL_LEGACY_LATITUDE = 15.485
TOULEL_LEGACY_LONGITUDE = -12.82


def coordinates_need_correction(latitude, longitude) -> bool:
    """True when a stored point is missing or still the retired northern pin."""
    if latitude is None or longitude is None:
        return True
    lat = float(latitude)
    lng = float(longitude)
    if abs(lat) < 1e-6 and abs(lng) < 1e-6:
        return True
    return (
        abs(lat - TOULEL_LEGACY_LATITUDE) < 0.01
        and abs(lng - TOULEL_LEGACY_LONGITUDE) < 0.01
    )
