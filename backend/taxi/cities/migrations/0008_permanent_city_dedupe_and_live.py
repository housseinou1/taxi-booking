"""Permanently merge duplicate cities, enforce unique identity, activate LIVE set.

CEO directive (2026-12-17): duplicate Atar / Kaédi / Nouadhibou / Rosso rows must
be merged (not hidden), every approved city must be LIVE in the backend, and
Nouakchott Nord / Ouest / Sud must remain administrative areas under one capital.
"""

from django.db import migrations, models
import django.db.models.deletion


def _tables(schema_editor):
    return set(schema_editor.connection.introspection.table_names())


def ensure_alias_and_subdivision_tables(apps, schema_editor):
    """Create CityAlias / CitySubdivision only when the physical tables are missing."""
    connection = schema_editor.connection
    tables = _tables(schema_editor)
    vendor = connection.vendor
    with connection.cursor() as cursor:
        if "cities_cityalias" not in tables:
            if vendor == "postgresql":
                cursor.execute(
                    """
                    CREATE TABLE cities_cityalias (
                        id bigserial PRIMARY KEY,
                        name varchar(100) NOT NULL,
                        normalized_name varchar(120) NOT NULL UNIQUE,
                        created_at timestamp with time zone NOT NULL,
                        city_id integer NOT NULL REFERENCES cities_city (id) DEFERRABLE INITIALLY DEFERRED
                    )
                    """
                )
            else:
                cursor.execute(
                    """
                    CREATE TABLE cities_cityalias (
                        id integer NOT NULL PRIMARY KEY AUTOINCREMENT,
                        name varchar(100) NOT NULL,
                        normalized_name varchar(120) NOT NULL UNIQUE,
                        created_at datetime NOT NULL,
                        city_id integer NOT NULL REFERENCES cities_city (id) DEFERRABLE INITIALLY DEFERRED
                    )
                    """
                )
        if "cities_citysubdivision" not in tables:
            if vendor == "postgresql":
                cursor.execute(
                    """
                    CREATE TABLE cities_citysubdivision (
                        id bigserial PRIMARY KEY,
                        group_name varchar(120) NOT NULL,
                        group_name_ar varchar(120) NOT NULL DEFAULT '',
                        name varchar(120) NOT NULL,
                        name_ar varchar(120) NOT NULL DEFAULT '',
                        latitude double precision NULL,
                        longitude double precision NULL,
                        city_id integer NOT NULL REFERENCES cities_city (id) DEFERRABLE INITIALLY DEFERRED,
                        CONSTRAINT unique_city_subdivision UNIQUE (city_id, group_name, name)
                    )
                    """
                )
            else:
                cursor.execute(
                    """
                    CREATE TABLE cities_citysubdivision (
                        id integer NOT NULL PRIMARY KEY AUTOINCREMENT,
                        group_name varchar(120) NOT NULL,
                        group_name_ar varchar(120) NOT NULL DEFAULT '',
                        name varchar(120) NOT NULL,
                        name_ar varchar(120) NOT NULL DEFAULT '',
                        latitude real NULL,
                        longitude real NULL,
                        city_id integer NOT NULL REFERENCES cities_city (id) DEFERRABLE INITIALLY DEFERRED
                    )
                    """
                )
                cursor.execute(
                    """
                    CREATE UNIQUE INDEX IF NOT EXISTS unique_city_subdivision
                    ON cities_citysubdivision (city_id, group_name, name)
                    """
                )


def run_correction(apps, schema_editor):
    from cities.city_merge import run_permanent_city_correction

    report = run_permanent_city_correction(actor=None)
    if report.get("remaining_duplicates"):
        raise RuntimeError(
            f"City duplicates remain after merge: {report['remaining_duplicates']}"
        )


def merge_locations_selibaby(apps, schema_editor):
    City = apps.get_model("locations", "City")
    Region = apps.get_model("locations", "Region")
    rows = list(City.objects.filter(name__iexact="Sélibaby").select_related("region"))
    if len(rows) < 2:
        rows = list(City.objects.filter(name__iexact="Selibaby").select_related("region"))
    if len(rows) < 2:
        return
    preferred = next((row for row in rows if "kh" in (row.region.name or "").lower()), None)
    canonical = preferred or sorted(rows, key=lambda city: city.pk)[0]
    Pricing = apps.get_model("locations", "CityPricing")
    try:
        PartnerTerritory = apps.get_model("partners", "PartnerTerritory")
    except LookupError:
        PartnerTerritory = None
    for row in rows:
        if row.pk == canonical.pk:
            continue
        for price in list(Pricing.objects.filter(city_id=row.pk)):
            if Pricing.objects.filter(city_id=canonical.pk, ride_type=price.ride_type).exists():
                price.delete()
            else:
                price.city_id = canonical.pk
                price.save(update_fields=["city"])
        if PartnerTerritory is not None:
            for territory in list(PartnerTerritory.objects.filter(city_id=row.pk)):
                if PartnerTerritory.objects.filter(city_id=canonical.pk, pk=territory.pk).exists():
                    continue
                clash = PartnerTerritory.objects.filter(city_id=canonical.pk).exists()
                if clash:
                    territory.delete()
                else:
                    territory.city_id = canonical.pk
                    territory.save(update_fields=["city"])
        row.delete()
    good_region = Region.objects.filter(name__iexact="Guidimakha").first()
    if good_region and canonical.region_id != good_region.pk:
        canonical.region = good_region
        canonical.save(update_fields=["region"])


class Migration(migrations.Migration):
    # PostgreSQL rejects CREATE INDEX on a table that still has pending trigger
    # events from DML in the same transaction. The merge RunPython must commit
    # before UniqueConstraint indexes are created.
    atomic = False

    dependencies = [
        ("cities", "0007_activate_operating_cities"),
        ("locations", "0006_place_suggestion"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.CreateModel(
                    name="CityAlias",
                    fields=[
                        ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                        ("name", models.CharField(max_length=100)),
                        ("normalized_name", models.CharField(max_length=120, unique=True)),
                        ("created_at", models.DateTimeField(auto_now_add=True)),
                        (
                            "city",
                            models.ForeignKey(
                                on_delete=django.db.models.deletion.CASCADE,
                                related_name="aliases",
                                to="cities.city",
                            ),
                        ),
                    ],
                    options={
                        "verbose_name_plural": "city aliases",
                        "ordering": ["normalized_name"],
                    },
                ),
                migrations.CreateModel(
                    name="CitySubdivision",
                    fields=[
                        ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                        ("group_name", models.CharField(max_length=120)),
                        ("group_name_ar", models.CharField(blank=True, default="", max_length=120)),
                        ("name", models.CharField(max_length=120)),
                        ("name_ar", models.CharField(blank=True, default="", max_length=120)),
                        ("latitude", models.FloatField(blank=True, null=True)),
                        ("longitude", models.FloatField(blank=True, null=True)),
                        (
                            "city",
                            models.ForeignKey(
                                on_delete=django.db.models.deletion.CASCADE,
                                related_name="subdivisions",
                                to="cities.city",
                            ),
                        ),
                    ],
                    options={"ordering": ["group_name", "name"]},
                ),
            ],
            database_operations=[
                migrations.RunPython(
                    ensure_alias_and_subdivision_tables, migrations.RunPython.noop
                ),
            ],
        ),
        migrations.AddField(
            model_name="city",
            name="normalized_name",
            field=models.CharField(blank=True, db_index=True, default="", max_length=120),
        ),
        migrations.AlterField(
            model_name="cityprofile",
            name="code",
            field=models.CharField(
                blank=True,
                db_index=True,
                default="",
                help_text="Stable short code for operations, e.g. ATR.",
                max_length=12,
            ),
        ),
        migrations.RunPython(run_correction, migrations.RunPython.noop),
        migrations.RunPython(merge_locations_selibaby, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="city",
            constraint=models.UniqueConstraint(
                condition=~models.Q(normalized_name=""),
                fields=("normalized_name",),
                name="unique_city_normalized_name",
            ),
        ),
        migrations.AddConstraint(
            model_name="cityprofile",
            constraint=models.UniqueConstraint(
                condition=~models.Q(code=""),
                fields=("code",),
                name="unique_city_profile_code",
            ),
        ),
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.AddConstraint(
                    model_name="citysubdivision",
                    constraint=models.UniqueConstraint(
                        fields=("city", "group_name", "name"),
                        name="unique_city_subdivision",
                    ),
                ),
            ],
            database_operations=[],  # created above when the table is new; existing DBs already have it
        ),
    ]
