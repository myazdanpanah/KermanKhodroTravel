"""Create the first company and the system admin account on a fresh server.

The install script calls this once. It is safe to call again: an existing
company is reused, and the admin password is set to the one you pass.

    python manage.py bootstrap_admin --company "کرمان خودرو" \
        --username admin --password 'strong-password' --email you@example.com
"""

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import ALL_MODULE_IDS, Company

User = get_user_model()


class Command(BaseCommand):
    help = "Create the first company and a system admin account, idempotently."

    def add_arguments(self, parser):
        parser.add_argument("--company", default="", help="Organization name")
        parser.add_argument("--username", default="", help="Admin username")
        parser.add_argument("--password", default="", help="Admin password")
        parser.add_argument("--email", default="", help="Admin email (optional)")
        parser.add_argument(
            "--check",
            action="store_true",
            help=(
                "Only report whether a superuser exists. Prints 'exists' and exits 0, "
                "or prints 'missing' and exits 1. Nothing is written."
            ),
        )

    def handle(self, *args, **options):
        # The installer uses --check to decide whether the admin step is still
        # needed. It reads one boolean from the database, so nothing about the
        # answer depends on shell quoting or on parsing extra output.
        if options["check"]:
            exists = User.objects.filter(is_superuser=True).exists()
            self.stdout.write("exists" if exists else "missing")
            if not exists:
                raise SystemExit(1)
            return

        company_name = (options["company"] or "").strip()
        username = (options["username"] or "").strip()
        password = options["password"] or ""
        email = (options["email"] or "").strip()

        if not company_name:
            raise CommandError("نام شرکت خالی است. --company را بدهید.")
        if not username:
            raise CommandError("نام کاربری خالی است. --username را بدهید.")
        if len(password) < 8:
            raise CommandError("رمز عبور باید حداقل ۸ نویسه باشد.")

        try:
            call_command("seed_default_modules")
        except Exception:  # noqa: BLE001 - module seeding is a convenience step
            self.stderr.write("هشدار: فهرست ماژول‌ها seed نشد.")

        with transaction.atomic():
            company = Company.objects.filter(name=company_name).first()
            if company is None:
                company = Company.objects.create(
                    name=company_name, enabled_modules=list(ALL_MODULE_IDS),
                )
                action = "ساخته شد"
            else:
                action = "از قبل بود"
                # A company with no modules shows an empty launcher, so fill it.
                if not company.enabled_modules:
                    company.enabled_modules = list(ALL_MODULE_IDS)
                    company.save(update_fields=["enabled_modules"])

            user, created = User.objects.get_or_create(
                username=username,
                defaults={"email": email, "role": "admin", "company": company},
            )
            user.email = email or user.email
            user.role = "admin"
            user.company = company
            user.is_staff = True
            user.is_superuser = True
            user.set_password(password)
            user.save()

        self.stdout.write(self.style.SUCCESS(
            f"شرکت «{company.name}» ({action}). "
            f"کاربر «{user.username}» ({'ایجاد شد' if created else 'به‌روزرسانی شد'})."
        ))
