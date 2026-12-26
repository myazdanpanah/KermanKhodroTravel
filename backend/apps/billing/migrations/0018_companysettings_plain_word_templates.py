from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("billing", "0017_companysettings_letterhead_config_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="companysettings",
            name="word_template_plain_path",
            field=models.CharField(
                blank=True,
                default="",
                help_text="نسخه خام و بدون سربرگ، امضا و مهر برای دریافت نامه خام.",
                max_length=500,
                verbose_name="قالب Word بدون سربرگ اعلامیه بدهی (اصلی)",
            ),
        ),
        migrations.AddField(
            model_name="companysettings",
            name="word_template_subsidiary_plain_path",
            field=models.CharField(
                blank=True,
                default="",
                help_text="نسخه خام و بدون سربرگ، امضا و مهر برای دریافت نامه خام.",
                max_length=500,
                verbose_name="قالب Word بدون سربرگ اعلامیه بدهی (شرکت زیرمجموعه)",
            ),
        ),
        migrations.AddField(
            model_name="companysettings",
            name="word_template_credit_plain_path",
            field=models.CharField(
                blank=True,
                default="",
                help_text="نسخه خام و بدون سربرگ، امضا و مهر برای دریافت نامه خام.",
                max_length=500,
                verbose_name="قالب Word بدون سربرگ اعلامیه بستانکاری",
            ),
        ),
    ]
