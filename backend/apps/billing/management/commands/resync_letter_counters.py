"""Resynchronise letter counters and recycled pools with existing invoices."""

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.billing.models import AvailableLetterNumber, Invoice, LetterSequence
from apps.billing.services.numbers import invoice_year_number, sync_sequence


class Command(BaseCommand):
    help = "Align LetterSequence counters and recycled pools with existing invoices."

    def add_arguments(self, parser):
        parser.add_argument("--payer-code", default="", help="Limit to one payer code.")
        parser.add_argument("--year", default="", help="Limit to one two-digit Jalali year.")
        parser.add_argument("--dry-run", action="store_true", help="Report without saving.")

    def handle(self, *args, **options):
        payer_filter = options["payer_code"].strip()
        year_filter = options["year"].strip()
        if year_filter:
            year_filter = year_filter.zfill(2)

        keys: set[tuple[str, str]] = set()
        for seq in LetterSequence.objects.all():
            keys.add((seq.payer_code, seq.year.zfill(2)))
        for available in AvailableLetterNumber.objects.all():
            keys.add((available.payer_code, available.year.zfill(2)))
        invoices = Invoice.objects.all()
        if payer_filter:
            invoices = invoices.filter(payer_code=payer_filter)
        for invoice in invoices.only("payer_code", "letter_number", "issue_date"):
            if payer_filter and invoice.payer_code != payer_filter:
                continue
            year_two, number = invoice_year_number(invoice)
            if number is not None:
                keys.add((invoice.payer_code, str(year_two).zfill(2)))

        if payer_filter:
            keys = {key for key in keys if key[0] == payer_filter}
        if year_filter:
            keys = {key for key in keys if key[1] == year_filter}

        changed = 0
        for payer_code, year in sorted(keys):
            if options["dry_run"]:
                result = sync_sequence(payer_code, year, dry_run=True)
            else:
                with transaction.atomic():
                    result = sync_sequence(payer_code, year)
            if result["last_number"] != result["previous_last_number"] or result["recycled_removed"]:
                changed += 1
            self.stdout.write(
                f"{result['payer_code']}/{result['year']}: "
                f"{result['previous_last_number']} -> {result['last_number']} "
                f"(top invoice {result['top']}, recycled removed {result['recycled_removed']})"
            )
        prefix = "dry-run: " if options["dry_run"] else ""
        self.stdout.write(
            self.style.SUCCESS(f"{prefix}resynced {len(keys)} counter(s), {changed} changed")
        )
