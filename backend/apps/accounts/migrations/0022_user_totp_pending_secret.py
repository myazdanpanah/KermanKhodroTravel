from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0021_user_totp"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="totp_pending_secret",
            field=models.CharField(blank=True, default="", max_length=64),
        ),
    ]
