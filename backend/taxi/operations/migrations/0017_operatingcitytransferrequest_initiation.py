from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("operations", "0016_operating_city_transfer_request"),
    ]

    operations = [
        migrations.AddField(
            model_name="operatingcitytransferrequest",
            name="initiation",
            field=models.CharField(
                choices=[
                    ("applicant", "Applicant request"),
                    ("admin_transfer", "CEO authorized transfer"),
                    ("admin_correction", "CEO administrative correction"),
                ],
                db_index=True,
                default="applicant",
                help_text="Who started the change: applicant self-service or CEO admin action.",
                max_length=32,
            ),
        ),
    ]
