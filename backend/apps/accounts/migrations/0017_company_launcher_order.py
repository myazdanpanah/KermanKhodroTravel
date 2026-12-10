from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0016_user_phone"),
    ]

    operations = [
        migrations.AddField(
            model_name="company",
            name="launcher_order",
            field=models.JSONField(
                blank=True,
                default=list,
                help_text='Launcher card order, e.g. ["finance", "office"]',
            ),
        ),
    ]
