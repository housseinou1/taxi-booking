import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("notifications", "0007_fcmtoken_app_version"),
    ]

    operations = [
        migrations.CreateModel(
            name="Broadcast",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("reference", models.CharField(max_length=32, unique=True)),
                ("category", models.CharField(choices=[("general", "General announcement"), ("emergency", "Emergency alert"), ("app_update", "Application update"), ("maintenance", "Maintenance notice"), ("security", "Security alert"), ("administrative", "Administrative instruction"), ("promotion", "Promotion"), ("reward", "Reward and bonus"), ("service_announcement", "New service announcement"), ("new_city", "New city announcement"), ("reminder", "Important reminder"), ("company", "Company communication")], default="general", max_length=32)),
                ("priority", models.CharField(choices=[("low", "Low"), ("normal", "Normal"), ("high", "High"), ("urgent", "Urgent")], default="normal", max_length=16)),
                ("status", models.CharField(choices=[("draft", "Draft"), ("scheduled", "Scheduled"), ("sending", "Sending"), ("sent", "Sent"), ("cancelled", "Cancelled"), ("failed", "Failed"), ("expired", "Expired")], default="draft", max_length=16)),
                ("title_en", models.CharField(max_length=200)),
                ("title_fr", models.CharField(blank=True, default="", max_length=200)),
                ("title_ar", models.CharField(max_length=200, blank=True, default="")),
                ("body_en", models.TextField(blank=True, default="")),
                ("body_fr", models.TextField(blank=True, default="")),
                ("body_ar", models.TextField(blank=True, default="")),
                ("image", models.ImageField(blank=True, null=True, upload_to="broadcasts/")),
                ("action_label", models.CharField(blank=True, default="", max_length=80)),
                ("action_url", models.CharField(blank=True, default="", max_length=255)),
                ("recipient_groups", models.JSONField(blank=True, default=list)),
                ("cities", models.JSONField(blank=True, default=list)),
                ("target_platforms", models.JSONField(blank=True, default=list)),
                ("target_apps", models.JSONField(blank=True, default=list)),
                ("target_app_versions", models.JSONField(blank=True, default=list)),
                ("channels", models.JSONField(blank=True, default=list)),
                ("scheduled_at", models.DateTimeField(blank=True, null=True)),
                ("expires_at", models.DateTimeField(blank=True, null=True)),
                ("sent_at", models.DateTimeField(blank=True, null=True)),
                ("is_test", models.BooleanField(default=False)),
                ("sms_approved", models.BooleanField(default=False)),
                ("target_app_for_update", models.CharField(blank=True, default="", max_length=16)),
                ("announced_version", models.CharField(blank=True, default="", max_length=32)),
                ("estimated_recipients", models.PositiveIntegerField(default=0)),
                ("submitted_count", models.PositiveIntegerField(default=0)),
                ("failed_count", models.PositiveIntegerField(default=0)),
                ("skipped_count", models.PositiveIntegerField(default=0)),
                ("opted_out_count", models.PositiveIntegerField(default=0)),
                ("last_error", models.TextField(blank=True, default="")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="broadcasts_created", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="BroadcastTemplate",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("key", models.SlugField(max_length=80, unique=True)),
                ("name", models.CharField(max_length=160)),
                ("category", models.CharField(choices=[("general", "General announcement"), ("emergency", "Emergency alert"), ("app_update", "Application update"), ("maintenance", "Maintenance notice"), ("security", "Security alert"), ("administrative", "Administrative instruction"), ("promotion", "Promotion"), ("reward", "Reward and bonus"), ("service_announcement", "New service announcement"), ("new_city", "New city announcement"), ("reminder", "Important reminder"), ("company", "Company communication")], default="general", max_length=32)),
                ("title_en", models.CharField(max_length=200)),
                ("title_fr", models.CharField(max_length=200, blank=True, default="")),
                ("title_ar", models.CharField(max_length=200, blank=True, default="")),
                ("body_en", models.TextField(blank=True, default="")),
                ("body_fr", models.TextField(blank=True, default="")),
                ("body_ar", models.TextField(blank=True, default="")),
                ("action_label", models.CharField(blank=True, default="", max_length=80)),
                ("action_url", models.CharField(blank=True, default="", max_length=255)),
                ("is_active", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="broadcast_templates_created", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["name"]},
        ),
        migrations.CreateModel(
            name="BroadcastRecipient",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("status", models.CharField(choices=[("pending", "Pending"), ("submitted", "Submitted to provider"), ("failed", "Failed"), ("skipped", "Skipped")], default="pending", max_length=16)),
                ("channels_attempted", models.JSONField(blank=True, default=list)),
                ("push_submitted", models.PositiveIntegerField(default=0)),
                ("push_failed", models.PositiveIntegerField(default=0)),
                ("provider_error", models.TextField(blank=True, default="")),
                ("submitted_at", models.DateTimeField(blank=True, null=True)),
                ("read_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("broadcast", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="recipients", to="broadcasts.broadcast")),
                ("notification", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="broadcast_links", to="notifications.notificationhistory")),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="broadcast_deliveries", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["id"], "unique_together": {("broadcast", "user")}},
        ),
        migrations.CreateModel(
            name="BroadcastRecipientGroup",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("broadcast", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="manual_recipients", to="broadcasts.broadcast")),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="broadcast_manual_selections", to=settings.AUTH_USER_MODEL)),
            ],
            options={"unique_together": {("broadcast", "user")}},
        ),
    ]
