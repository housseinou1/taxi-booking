from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("correspondence", "0002_company_identity_and_issued_on"),
    ]

    operations = [
        migrations.AddField(
            model_name="correspondencedocument",
            name="decision_reason",
            field=models.TextField(blank=True, default=""),
        ),
    ]
