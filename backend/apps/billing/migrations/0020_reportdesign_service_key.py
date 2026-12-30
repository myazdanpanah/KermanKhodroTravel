from django.db import migrations, models


def set_existing_to_general(apps, schema_editor):
    ReportDesign = apps.get_model("billing", "ReportDesign")
    ReportDesign.objects.all().update(service_key="general")


class Migration(migrations.Migration):

    dependencies = [
        ("billing", "0019_approvalrequest_train_data"),
    ]

    operations = [
        migrations.AddField(
            model_name="reportdesign",
            name="service_key",
            field=models.CharField(
                default="general", max_length=20, verbose_name="نوع خدمت"
            ),
        ),
        migrations.RunPython(set_existing_to_general, migrations.RunPython.noop),
        migrations.RemoveField(
            model_name="reportdesign",
            name="id",
        ),
        migrations.AlterField(
            model_name="reportdesign",
            name="service_key",
            field=models.CharField(
                choices=[
                    ("general", "پیش‌فرض (همه خدمات)"),
                    ("flight", "پرواز"),
                    ("train", "قطار"),
                    ("hotel", "هتل"),
                    ("service", "خدمات"),
                ],
                default="general",
                max_length=20,
                primary_key=True,
                serialize=False,
                verbose_name="نوع خدمت",
            ),
        ),
    ]
