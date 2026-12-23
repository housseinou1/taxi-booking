from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("notifications", "0006_alter_fcmtoken_app_type"),
    ]

    operations = [
        migrations.AddField(
            model_name="fcmtoken",
            name="app_version",
            field=models.CharField(blank=True, default="", max_length=32),
        ),
    ]
