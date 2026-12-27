"""
Letter numbering (spec §5.1).

Format: YYYY/COMPANYCODE/NNNNN — the four-digit Jalali year, the payer's
company code and a five-digit per-payer, per-year sequence. A reversed invoice
keeps its number: a printed letter number is never handed out twice.

Reservation runs inside a single transaction and locks the sequence row, so
two concurrent approvals can never receive the same number.
"""

from __future__ import annotations

import datetime as dt
import re

import jdatetime
from django.db import IntegrityError, transaction
from django.db.models import Min

from ..models import AvailableLetterNumber, Invoice, LetterSequence

_LAST_INT_RE = re.compile(r"(\d+)(?!.*\d)")
_FIRST_YEAR_RE = re.compile(r"(\d{4})")
_CANONICAL_LETTER_NUMBER_RE = re.compile(r"^(\d{4})/([^/]+)/(\d+)$")


class NumberingError(RuntimeError):
    pass


def jalali_century_prefix() -> str:
    """First two digits of the current Jalali year (e.g. '۱۴' برای ۱۴۰۴)."""
    return str(jdatetime.date.today().year)[:2]


def full_letter_number(year_two: str, number: int, payer_code: str = "") -> str:
    """('04', 12, '5001') -> '1404/5001/00012' (YYYY/COMPANYCODE/NNNNN)."""
    year_two = str(year_two).zfill(2)
    century = jalali_century_prefix()
    # A two-digit year in the 90s belongs to the previous century (1370s).
    if int(year_two) >= 50 and century == "14":
        century = "13"
    code = str(payer_code or "").strip() or "0"
    return f"{century}{year_two}/{code}/{int(number):05d}"


def peek(payer_code: str, year: str) -> int:
    """Read-only preview: lowest recycled number, else last + 1, else 1."""
    free = (
        AvailableLetterNumber.objects.filter(payer_code=payer_code, year=year)
        .aggregate(lowest=Min("number"))
        .get("lowest")
    )
    if free is not None:
        return int(free)

    last = (
        LetterSequence.objects.filter(payer_code=payer_code, year=year)
        .values_list("last_number", flat=True)
        .first()
    )
    if last is not None:
        return int(last) + 1
    return 1


def sync_sequence(
    payer_code: str,
    year: str,
    *,
    sequence: LetterSequence | None = None,
    dry_run: bool = False,
) -> dict:
    """Deterministically align a counter and recycled pool with existing invoices.

    Only invoices whose parsed year equals ``year`` are counted. Canonical
    numbers (YYYY/CODE/NNNNN) use the embedded year; legacy shapes fall back to
    ``year_from_invoice`` + ``number_from_letter``. Errors are not swallowed.
    """
    year = str(year).zfill(2)
    if sequence is None:
        if dry_run:
            sequence = LetterSequence.objects.filter(payer_code=payer_code, year=year).first()
        else:
            sequence = _locked_sequence(payer_code, year)

    top = 0
    used: set[int] = set()
    for invoice in Invoice.objects.filter(payer_code=payer_code).only("letter_number", "issue_date"):
        invoice_year, number = invoice_year_number(invoice)
        if number is None or invoice_year != year:
            continue
        used.add(number)
        if number > top:
            top = number

    previous = sequence.last_number if sequence is not None else 0
    new_last = max(previous, top)
    recycled_removed = 0
    if used:
        recycled_removed = AvailableLetterNumber.objects.filter(
            payer_code=payer_code, year=year, number__in=used
        ).count()

    if not dry_run:
        if sequence is None:
            sequence = _locked_sequence(payer_code, year)
        if top > sequence.last_number:
            sequence.last_number = top
            sequence.save(update_fields=["last_number"])
        if used:
            AvailableLetterNumber.objects.filter(
                payer_code=payer_code, year=year, number__in=used
            ).delete()
        new_last = sequence.last_number

    return {
        "payer_code": payer_code,
        "year": year,
        "previous_last_number": previous,
        "last_number": new_last,
        "top": top,
        "recycled_removed": recycled_removed,
    }


@transaction.atomic
def reserve_numbers(payer_code: str, year: str, count: int = 1) -> list[int]:
    """
    Atomically reserve ``count`` numbers for a payer/year.

    Locks the sequence row for the whole transaction; recycled numbers are
    removed from ``available_letter_numbers`` as they are handed out.
    """
    if count < 1:
        return []

    sequence = _locked_sequence(payer_code, year)
    # Deterministically align the counter and recycled pool with invoices that
    # already exist, so a drifted counter can never hand out a printed number.
    sync_sequence(payer_code, year, sequence=sequence)
    reserved: list[int] = []

    for _ in range(count):
        free = (
            AvailableLetterNumber.objects.select_for_update()
            .filter(payer_code=payer_code, year=year)
            .order_by("number")
            .first()
        )
        if free is not None:
            number = free.number
            free.delete()
        else:
            number = sequence.last_number + 1
            sequence.last_number = number
            sequence.save(update_fields=["last_number"])
        reserved.append(number)

    return reserved


def _locked_sequence(payer_code: str, year: str) -> LetterSequence:
    """Return the sequence row locked FOR UPDATE, creating it if needed."""
    try:
        with transaction.atomic():
            return (
                LetterSequence.objects.select_for_update()
                .get(payer_code=payer_code, year=year)
            )
    except LetterSequence.DoesNotExist:
        pass

    try:
        with transaction.atomic():
            return LetterSequence.objects.create(payer_code=payer_code, year=year)
    except IntegrityError:
        # Another transaction created it first; take the lock now.
        return LetterSequence.objects.select_for_update().get(payer_code=payer_code, year=year)


@transaction.atomic
def release_numbers(payer_code: str, year: str, numbers: list[int]) -> None:
    """Return numbers to the recyclable pool (spec: ON CONFLICT DO NOTHING)."""
    AvailableLetterNumber.objects.bulk_create(
        [
            AvailableLetterNumber(payer_code=payer_code, year=year, number=int(n))
            for n in numbers
        ],
        ignore_conflicts=True,
    )


def year_from_invoice(invoice: Invoice) -> str:
    """Derive the two-digit Jalali year of an invoice (spec §5.1)."""
    if invoice.issue_date:
        return f"{jdatetime.date.fromgregorian(date=invoice.issue_date).year % 100:02d}"

    match = _FIRST_YEAR_RE.search(invoice.letter_number or "")
    if match:
        return match.group(1)[-2:]

    return f"{jdatetime.date.today().year % 100:02d}"


def parse_letter_number(letter_number: str) -> tuple[str | None, int | None]:
    """Parse a letter number into (two-digit year, sequence number).

    Canonical YYYY/CODE/NNNNN returns the embedded year. Legacy shapes return
    ``None`` for the year and the sequence from ``number_from_letter``.
    """
    raw = (letter_number or "").strip()
    match = _CANONICAL_LETTER_NUMBER_RE.match(raw)
    if match:
        return match.group(1)[-2:], int(match.group(3))
    number = number_from_letter(raw)
    if number is None:
        return None, None
    return None, number


def invoice_year_number(invoice: Invoice) -> tuple[str, int | None]:
    """Deterministic (year, sequence) for an invoice's letter number."""
    year_two, number = parse_letter_number(invoice.letter_number)
    if number is None:
        return year_from_invoice(invoice), None
    if year_two is None:
        year_two = year_from_invoice(invoice)
    return year_two, number


def number_from_letter(letter_number: str) -> int | None:
    """
    Sequence part of a letter number: '1404/5001/00012' -> 12.

    The sequence is the last numeric run (also works for legacy shapes such as
    '1404012'), and a bare number is accepted as-is.
    """
    raw = letter_number or ""
    runs = re.findall(r"\d+", raw)
    if not runs:
        return None
    if len(runs) == 1 and "/" not in raw and len(runs[0]) >= 5:
        # Legacy YYYYNNN numbers stored without separators.
        return int(runs[0][-3:])
    return int(runs[-1])


def peek_letter(
    payer_code: str, date: dt.date | None = None, jalali_year: int | None = None
) -> str:
    """Preview the next full letter number (does not reserve it).

    ``jalali_year`` wins over ``date`` so the preview matches the year the
    approval will actually be numbered in.
    """
    if jalali_year:
        year_two = f"{int(jalali_year) % 100:02d}"
    else:
        date = date or dt.date.today()
        year_two = f"{jdatetime.date.fromgregorian(date=date).year % 100:02d}"
    return full_letter_number(year_two, peek(payer_code, year_two), payer_code)
