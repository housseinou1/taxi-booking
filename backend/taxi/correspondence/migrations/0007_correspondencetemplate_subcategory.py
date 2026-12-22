from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("correspondence", "0006_correspondencedocument_page_margins_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="correspondencetemplate",
            name="subcategory",
            field=models.CharField(blank=True, default="", max_length=48),
        ),
    ]
