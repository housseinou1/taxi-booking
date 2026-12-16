from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("locations", "0005_activate_toulel_coordinates"),
    ]

    operations = [
        migrations.CreateModel(
            name="PlaceSuggestion",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("city", models.CharField(max_length=40)),
                ("name_fr", models.CharField(max_length=80)),
                ("name_ar", models.CharField(blank=True, max_length=80)),
                ("name_key", models.CharField(max_length=120)),
                ("moughataa", models.CharField(blank=True, max_length=80)),
                ("kind", models.CharField(choices=[("neighborhood", "Neighborhood"), ("landmark", "Landmark"), ("sector", "Sector"), ("market", "Market"), ("intersection", "Intersection"), ("extension", "Extension")], default="neighborhood", max_length=20)),
                ("sector", models.CharField(blank=True, max_length=80)),
                ("aliases", models.JSONField(blank=True, default=list)),
                ("note", models.CharField(blank=True, max_length=240)),
                ("status", models.CharField(choices=[("pending", "Pending"), ("approved", "Approved"), ("rejected", "Rejected")], db_index=True, default="pending", max_length=16)),
                ("coordinates_verified", models.BooleanField(default=False)),
                ("latitude", models.FloatField(blank=True, null=True)),
                ("longitude", models.FloatField(blank=True, null=True)),
                ("private_latitude", models.FloatField(blank=True, null=True)),
                ("private_longitude", models.FloatField(blank=True, null=True)),
                ("source_app", models.CharField(blank=True, max_length=16)),
                ("review_note", models.CharField(blank=True, max_length=240)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("reviewed_at", models.DateTimeField(blank=True, null=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("reviewed_by", models.ForeignKey(blank=True, null=True, on_delete=models.deletion.SET_NULL, related_name="reviewed_place_suggestions", to=settings.AUTH_USER_MODEL)),
                ("submitted_by", models.ForeignKey(blank=True, null=True, on_delete=models.deletion.SET_NULL, related_name="place_suggestions", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "ordering": ["-created_at"],
            },
        ),
        migrations.AddIndex(
            model_name="placesuggestion",
            index=models.Index(fields=["city", "status", "name_key"], name="place_sugg_city_status_key"),
        ),
        migrations.AddConstraint(
            model_name="placesuggestion",
            constraint=models.UniqueConstraint(condition=models.Q(status__in=["pending", "approved"]), fields=("city", "name_key"), name="unique_open_place_suggestion"),
        ),
    ]
