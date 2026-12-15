from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("employees", "0010_idcardofficialsettings"),
    ]

    operations = [
        migrations.AddField(
            model_name="staffemployee",
            name="approval_stage",
            field=models.CharField(
                choices=[
                    ("recorded", "Recorded before this workflow"),
                    ("pending_hr", "Pending HR verification"),
                    ("pending_ceo", "Pending CEO approval"),
                    ("ceo_approved", "CEO approved, awaiting activation"),
                    ("active", "Activated"),
                    ("rejected", "Rejected"),
                ],
                db_index=True,
                default="recorded",
                help_text="Hiring workflow. Existing employees stay recorded. Pending CEO approval is only the pending_ceo stage.",
                max_length=20,
            ),
        ),
        migrations.AlterField(
            model_name="employeeidcard",
            name="status",
            field=models.CharField(
                choices=[
                    ("valid", "Valid"),
                    ("expired", "Expired"),
                    ("deactivated", "Deactivated"),
                    ("replaced", "Replaced"),
                    ("revoked", "Revoked"),
                    ("lost", "Lost"),
                ],
                default="valid",
                max_length=20,
            ),
        ),
        migrations.CreateModel(
            name="DepartmentOffice",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=120)),
                ("city", models.CharField(blank=True, default="", max_length=60)),
                ("responsibilities", models.TextField(blank=True, default="")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "director",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="directed_departments",
                        to="employees.staffemployee",
                    ),
                ),
            ],
            options={"ordering": ["name", "city"]},
        ),
        migrations.AddConstraint(
            model_name="departmentoffice",
            constraint=models.UniqueConstraint(fields=("name", "city"), name="unique_department_city"),
        ),
        migrations.CreateModel(
            name="EmploymentContract",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("reference", models.CharField(max_length=40, unique=True)),
                (
                    "contract_type",
                    models.CharField(
                        choices=[
                            ("permanent", "Permanent"),
                            ("fixed_term", "Fixed term"),
                            ("internship", "Internship"),
                        ],
                        max_length=20,
                    ),
                ),
                ("start_date", models.DateField()),
                ("end_date", models.DateField(blank=True, null=True)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("draft", "Draft"),
                            ("pending_approval", "Pending approval"),
                            ("active", "Active"),
                            ("ended", "Ended"),
                        ],
                        default="draft",
                        max_length=20,
                    ),
                ),
                ("document_key", models.CharField(blank=True, default="", max_length=255)),
                ("approved_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "approved_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="employment_contracts_approved",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "employee",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="contracts",
                        to="employees.staffemployee",
                    ),
                ),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="EmployeeDocument",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                (
                    "category",
                    models.CharField(
                        choices=[
                            ("identity", "Identity document"),
                            ("employment", "Employment document"),
                            ("qualification", "Professional qualification"),
                            ("photograph", "Photograph"),
                            ("signature", "Authorized signature"),
                        ],
                        max_length=20,
                    ),
                ),
                ("title", models.CharField(max_length=160)),
                ("issue_date", models.DateField(blank=True, null=True)),
                ("expires_on", models.DateField(blank=True, null=True)),
                (
                    "verification_status",
                    models.CharField(
                        choices=[
                            ("unverified", "Unverified"),
                            ("verified", "Verified"),
                            ("rejected", "Rejected"),
                        ],
                        default="unverified",
                        max_length=20,
                    ),
                ),
                ("storage_key", models.CharField(blank=True, default="", max_length=255)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "employee",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="documents",
                        to="employees.staffemployee",
                    ),
                ),
                (
                    "uploaded_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="employee_documents_uploaded",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="PayrollPeriod",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("label", models.CharField(max_length=40)),
                ("starts_on", models.DateField()),
                ("ends_on", models.DateField()),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("open", "Open"),
                            ("pending_ceo", "Pending CEO approval"),
                            ("ceo_approved", "CEO approved"),
                            ("rejected", "Rejected"),
                        ],
                        default="open",
                        max_length=20,
                    ),
                ),
                ("approved_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "approved_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="payroll_periods_approved",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={"ordering": ["-starts_on"]},
        ),
        migrations.AddConstraint(
            model_name="payrollperiod",
            constraint=models.UniqueConstraint(fields=("starts_on", "ends_on"), name="unique_payroll_period"),
        ),
        migrations.CreateModel(
            name="PayrollEntry",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("basic_salary_mru", models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True)),
                ("allowances_mru", models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True)),
                ("bonuses_mru", models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True)),
                ("deductions_mru", models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True)),
                ("gross_salary_mru", models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True)),
                ("net_salary_mru", models.DecimalField(blank=True, decimal_places=2, max_digits=12, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "employee",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="payroll_entries",
                        to="employees.staffemployee",
                    ),
                ),
                (
                    "period",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="entries",
                        to="employees.payrollperiod",
                    ),
                ),
            ],
            options={"ordering": ["employee__employee_number"]},
        ),
        migrations.AddConstraint(
            model_name="payrollentry",
            constraint=models.UniqueConstraint(fields=("period", "employee"), name="unique_payroll_entry"),
        ),
    ]
