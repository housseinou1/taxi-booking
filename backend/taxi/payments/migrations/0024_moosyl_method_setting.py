from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("payments", "0023_alter_payment_method_alter_paymentrecord_method_and_more"),
    ]

    operations = [
        migrations.CreateModel(
            name="MoosylMethodSetting",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("code", models.CharField(max_length=32, unique=True)),
                ("is_active", models.BooleanField(default=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
        ),
        migrations.AlterField(
            model_name="payment",
            name="method",
            field=models.CharField(
                choices=[
                    ("cash", "Cash"),
                    ("card", "Card"),
                    ("bank_account", "Bank Account"),
                    ("bankily", "Bankily"),
                    ("masrvi", "Masravi"),
                    ("seddad", "Seddad"),
                    ("bim_bank", "BimBank"),
                    ("bci_pay", "BCI Pay"),
                    ("amanty", "Amanty"),
                    ("moosyl", "Moosyl (aggregator)"),
                    ("wallet", "Yala Wallet"),
                    ("corporate", "Corporate Account"),
                    ("test", "Test"),
                ],
                default="test",
                max_length=30,
            ),
        ),
        migrations.AlterField(
            model_name="paymentrecord",
            name="method",
            field=models.CharField(
                choices=[
                    ("cash", "Cash"),
                    ("card", "Card"),
                    ("wallet", "Wallet"),
                    ("bankily", "Bankily"),
                    ("masrvi", "Masravi"),
                    ("seddad", "Seddad"),
                    ("masravi", "Masrvi"),
                    ("sedad", "Sedad"),
                    ("bim_bank", "BimBank"),
                    ("bci_pay", "BCI Pay"),
                    ("amanty", "Amanty"),
                    ("moosyl", "Moosyl (aggregator)"),
                    ("promo_credit", "Promo / Credit"),
                ],
                default="cash",
                max_length=20,
            ),
        ),
    ]
