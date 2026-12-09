from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("messaging", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="conversation",
            name="kind",
            field=models.CharField(
                choices=[
                    ("DIRECT", "Direct"),
                    ("GROUP", "Group"),
                    ("DEPARTMENT", "Department"),
                    ("PROJECT", "Project"),
                    ("CHANNEL", "Announcement Channel"),
                ],
                db_index=True,
                default="DIRECT",
                max_length=20,
            ),
        ),
    ]
