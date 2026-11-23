import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("operations", "0018_remove_operatingcitytransferrequest_op_ocxfer_status_req_and_more"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ContactMessage",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("reference", models.CharField(db_index=True, max_length=32, unique=True)),
                ("name", models.CharField(max_length=80)),
                ("email", models.EmailField(max_length=120)),
                ("phone", models.CharField(blank=True, default="", max_length=30)),
                (
                    "topic",
                    models.CharField(
                        choices=[
                            ("t1", "A trip or ride"),
                            ("t2", "Driving with YALA"),
                            ("t3", "A delivery"),
                            ("t4", "Payment or wallet"),
                            ("t5", "My account"),
                            ("t6", "Safety"),
                            ("t7", "Something else"),
                        ],
                        max_length=10,
                    ),
                ),
                (
                    "department",
                    models.CharField(
                        choices=[
                            ("support", "Customer Support"),
                            ("driver_ops", "Driver Operations"),
                            ("delivery_ops", "Delivery Operations"),
                            ("finance", "Finance"),
                            ("trust_safety", "Trust & Safety"),
                        ],
                        max_length=20,
                    ),
                ),
                ("message", models.TextField()),
                ("consent_given", models.BooleanField(default=False)),
                ("language", models.CharField(blank=True, default="", max_length=8)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("new", "New"),
                            ("in_progress", "In Progress"),
                            ("resolved", "Resolved"),
                            ("closed", "Closed"),
                            ("spam", "Spam"),
                        ],
                        db_index=True,
                        default="new",
                        max_length=20,
                    ),
                ),
                ("internal_notes", models.TextField(blank=True, default="")),
                ("ip_address", models.GenericIPAddressField(blank=True, null=True)),
                ("user_agent", models.CharField(blank=True, default="", max_length=500)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "handled_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="handled_contact_messages",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["status", "-created_at"], name="operations__status_2c2f68_idx"),
                    models.Index(fields=["department", "-created_at"], name="operations__departm_8e0f74_idx"),
                    models.Index(fields=["email", "-created_at"], name="operations__email_2d2a61_idx"),
                ],
            },
        ),
    ]
