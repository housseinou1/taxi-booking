from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("correspondence", "0004_recipient_email_and_send_log"),
    ]

    operations = [
        migrations.AlterField(
            model_name="correspondencedocument",
            name="language",
            field=models.CharField(default="fr", max_length=2),
        ),
    ]
