from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0018_user_can_view_management"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="can_crm_view",
            field=models.BooleanField(default=True, verbose_name="مشاهدهٔ CRM"),
        ),
        migrations.AddField(
            model_name="user",
            name="can_crm_edit",
            field=models.BooleanField(default=False, verbose_name="ویرایش CRM"),
        ),
        migrations.AddField(
            model_name="user",
            name="can_crm_delete",
            field=models.BooleanField(default=False, verbose_name="حذف CRM"),
        ),
        migrations.AddField(
            model_name="user",
            name="can_crm_close",
            field=models.BooleanField(default=False, verbose_name="بستن معامله"),
        ),
        migrations.AddField(
            model_name="user",
            name="can_crm_convert",
            field=models.BooleanField(default=False, verbose_name="تبدیل سرنخ"),
        ),
    ]
