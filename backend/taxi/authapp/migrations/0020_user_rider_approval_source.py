from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("authapp", "0019_emailverificationcode"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="rider_approval_source",
            field=models.CharField(
                blank=True,
                choices=[
                    ("", "Not recorded"),
                    ("automatic", "Automatically approved"),
                    ("manual", "Manually approved"),
                ],
                default="",
                max_length=20,
            ),
        ),
    ]
