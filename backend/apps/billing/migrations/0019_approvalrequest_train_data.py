from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("billing", "0018_companysettings_plain_word_templates"),
    ]

    operations = [
        migrations.AddField(
            model_name="approvalrequest",
            name="train_data",
            field=models.JSONField(blank=True, default=list, verbose_name="داده قطار"),
        ),
    ]
