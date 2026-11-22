from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("legal", "0003_alter_accountdeletionrequest_verification_code"),
    ]

    operations = [
        migrations.AlterField(
            model_name="accountdeletionrequest",
            name="user_type",
            field=models.CharField(
                blank=True,
                choices=[
                    ("rider", "Rider"),
                    ("driver", "Driver"),
                    ("courier", "Courier"),
                    ("merchant", "Merchant"),
                ],
                default="",
                max_length=20,
            ),
        ),
    ]
