# Generated for hashed verification-code storage (SHA-256 hex = 64 chars).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("legal", "0002_accountdeletionrequest"),
    ]

    operations = [
        migrations.AlterField(
            model_name="accountdeletionrequest",
            name="verification_code",
            field=models.CharField(blank=True, default="", max_length=64),
        ),
    ]
