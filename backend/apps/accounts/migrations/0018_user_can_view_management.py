# Generated manually for the per-user management dashboard access flag.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0017_company_launcher_order"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="can_view_management",
            field=models.BooleanField(default=False, verbose_name="مشاهده داشبورد مدیریتی"),
        ),
    ]
