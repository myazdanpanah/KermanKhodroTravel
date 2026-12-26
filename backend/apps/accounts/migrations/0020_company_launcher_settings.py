from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0019_user_crm_permissions"),
    ]

    operations = [
        migrations.AddField(
            model_name="company",
            name="launcher_hero",
            field=models.ImageField(
                blank=True, null=True, upload_to="launcher/", verbose_name="تصویر هیرو لانچر"
            ),
        ),
        migrations.AddField(
            model_name="company",
            name="login_background",
            field=models.ImageField(
                blank=True, null=True, upload_to="branding/", verbose_name="تصویر پس‌زمینه ورود"
            ),
        ),
        migrations.AddField(
            model_name="company",
            name="launcher_user_reorder",
            field=models.BooleanField(
                default=False,
                verbose_name="اجازه جابجایی ترتیب کارت‌های لانچر به کاربران",
            ),
        ),
    ]
