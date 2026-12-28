"""Excel customer statements: invoices (debit), payments (credit), balance."""

from __future__ import annotations

import io
import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from ..models import Credit, Invoice, ManualDebt, Payer, Payment
from .normalize import gregorian_to_persian

HEADER_FILL = PatternFill("solid", fgColor="1F2937")
HEADER_FONT = Font(name="B Nazanin", size=11, bold=True, color="FFFFFF")
BODY_FONT = Font(name="B Nazanin", size=11)
BOLD_FONT = Font(name="B Nazanin", size=11, bold=True)
THIN = Side(style="thin", color="D1D5DB")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
MONEY = '#,##0;[Red]-#,##0'


def _debit_rows(payer_code: str | None = None) -> list[dict]:
    entries = []
    qs_invoices = Invoice.objects.filter(reversed_at__isnull=True)
    if payer_code:
        qs_invoices = qs_invoices.filter(payer_code=payer_code)

    approval_map = {}
    letters = [inv.letter_number for inv in qs_invoices if inv.letter_number]
    if letters:
        from ..models import ApprovalRequest
        for ar in ApprovalRequest.objects.filter(letter_number__in=letters).select_related("approved_by", "requester"):
            approver = ""
            if ar.approved_by:
                approver = ar.approved_by.get_full_name() or ar.approved_by.username
            requester = ""
            if ar.requester_name:
                requester = ar.requester_name
            elif ar.requester:
                requester = ar.requester.get_full_name() or ar.requester.username
            approval_map[ar.letter_number] = (approver, requester)

    for invoice in qs_invoices:
        desc_parts = [invoice.invoice_type]
        if invoice.letter_number:
            desc_parts.append(f"شماره نامه {invoice.letter_number}")
        if invoice.description and invoice.description.strip():
            desc_parts.append(invoice.description.strip())
        description = " — ".join(desc_parts)

        approver, req_name = approval_map.get(invoice.letter_number, ("", ""))
        if not req_name and invoice.requester_id:
            req_name = invoice.requester.get_full_name() or invoice.requester.username

        entries.append(
            {
                "date": invoice.issue_date,
                "kind": "صورتحساب",
                "payer_code": invoice.payer_code,
                "payer_name": invoice.payer,
                "description": description,
                "reference": invoice.letter_number,
                "tracking": "",
                "debit": int(invoice.amount or 0),
                "credit": 0,
                "approved_by": approver,
                "requester": req_name,
            }
        )

    qs_debts = ManualDebt.objects.all()
    if payer_code:
        qs_debts = qs_debts.filter(payer_code=payer_code)
    for debt in qs_debts:
        desc = debt.description or "بدهی دستی"
        if debt.notes and debt.notes.strip():
            desc = f"{desc} ({debt.notes.strip()})"
        entries.append(
            {
                "date": debt.date,
                "kind": "بدهی دستی",
                "payer_code": debt.payer_code,
                "payer_name": "",
                "description": desc,
                "reference": debt.notes or "ثبت دستی",
                "tracking": "",
                "debit": int(debt.amount or 0),
                "credit": 0,
                "approved_by": "",
                "requester": "",
            }
        )
    return entries


def _credit_rows(payer_code: str | None = None) -> list[dict]:
    entries = []
    qs_payments = Payment.objects.all()
    if payer_code:
        qs_payments = qs_payments.filter(payer_code=payer_code)
    for payment in qs_payments:
        ref_parts = []
        if payment.tracking_number and payment.tracking_number.strip():
            ref_parts.append(f"پیگیری: {payment.tracking_number.strip()}")
        if payment.payment_code and payment.payment_code.strip():
            ref_parts.append(f"کد: {payment.payment_code.strip()}")
        ref = " | ".join(ref_parts) if ref_parts else (payment.tracking_number or payment.payment_code or "دریافت بانکی")

        entries.append(
            {
                "date": payment.payment_date,
                "kind": "پرداخت",
                "payer_code": payment.payer_code,
                "payer_name": payment.payer_name,
                "description": payment.description or "دریافت از شرکت / واریز وجه",
                "reference": ref,
                "tracking": (payment.tracking_number or "").strip(),
                "debit": 0,
                "credit": int(payment.amount or 0),
                "approved_by": "",
                "requester": "",
            }
        )

    qs_credits = Credit.objects.all()
    if payer_code:
        qs_credits = qs_credits.filter(payer_code=payer_code)
    for credit in qs_credits:
        entries.append(
            {
                "date": credit.credit_date,
                "kind": "بستانکاری",
                "payer_code": credit.payer_code,
                "payer_name": "",
                "description": credit.description or "اعلامیه بستانکاری",
                "reference": credit.invoice_number or "سند بستانکاری",
                "tracking": "",
                "debit": 0,
                "credit": int(credit.amount or 0),
                "approved_by": "",
                "requester": "",
            }
        )
    return entries


def statement_rows(payer_code: str) -> list[dict]:
    """Chronological ledger with a running balance."""
    entries = _debit_rows(payer_code) + _credit_rows(payer_code)
    entries.sort(key=lambda item: (item["date"], item["kind"]))
    running = 0
    for entry in entries:
        running += entry["debit"] - entry["credit"]
        entry["balance"] = running
    return entries


def _letter_sort_key(value: str):
    parts = re.split(r"(\d+)", str(value or ""))
    return tuple((0, int(part)) if part.isdigit() else (1, part) for part in parts)


def grouped_statement_rows(payer_code: str) -> list[dict]:
    """Ledger rows grouped per invoice letter for the Excel export.

    Each invoice is followed directly by the payments and credits settled
    against it, ordered by letter number. The balance column keeps the
    chronological running balance, so the totals stay the same.
    """
    rows = statement_rows(payer_code)
    invoice_letters = {
        str(row.get("reference") or "").strip()
        for row in rows
        if row["kind"] == "صورتحساب" and row.get("reference")
    }
    groups: dict[str, dict] = {}
    unlinked: list[dict] = []
    for row in rows:
        letter = ""
        if row["kind"] == "صورتحساب":
            letter = str(row.get("reference") or "").strip()
        elif row["kind"] == "پرداخت":
            tracking = str(row.get("tracking") or "").strip()
            if tracking in invoice_letters:
                letter = tracking
        elif row["kind"] == "بستانکاری":
            candidate = str(row.get("reference") or "").strip()
            if candidate in invoice_letters:
                letter = candidate
        if not letter:
            unlinked.append(row)
            continue
        group = groups.setdefault(letter, {"invoices": [], "settlements": []})
        if row["kind"] == "صورتحساب":
            group["invoices"].append(row)
        else:
            group["settlements"].append(row)

    result: list[dict] = []
    for letter in sorted(groups, key=_letter_sort_key):
        group = groups[letter]
        result.extend(group["invoices"])
        for row in sorted(group["settlements"], key=lambda item: (item["date"], item["kind"])):
            result.append({**row, "reference": letter})
    result.extend(unlinked)
    return result


def statement_totals(rows: list[dict]) -> dict:
    return {
        "debit": sum(row["debit"] for row in rows),
        "credit": sum(row["credit"] for row in rows),
        "balance": sum(row["debit"] - row["credit"] for row in rows),
    }


def payer_breakdown(payer_code: str) -> dict:
    """Split the ledger into the four sources customers ask about."""
    invoices = sum(
        int(value or 0)
        for value in Invoice.objects.filter(payer_code=payer_code, reversed_at__isnull=True).values_list("amount", flat=True)
    )
    debts = sum(
        int(value or 0)
        for value in ManualDebt.objects.filter(payer_code=payer_code).values_list("amount", flat=True)
    )
    payments = sum(
        int(value or 0)
        for value in Payment.objects.filter(payer_code=payer_code).values_list("amount", flat=True)
    )
    credits = sum(
        int(value or 0)
        for value in Credit.objects.filter(payer_code=payer_code).values_list("amount", flat=True)
    )
    return {
        "invoices": invoices,
        "debts": debts,
        "debit": invoices + debts,
        "payments": payments,
        "credits": credits,
        "credit": payments + credits,
        "balance": invoices + debts - payments - credits,
    }


def _style_sheet(sheet, widths: list[int]) -> None:
    sheet.sheet_view.rightToLeft = True
    for index, width in enumerate(widths, start=1):
        sheet.column_dimensions[get_column_letter(index)].width = width
    for row in sheet.iter_rows():
        for cell in row:
            if not cell.font.bold:
                cell.font = BODY_FONT
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            cell.border = BORDER


def _write_header(sheet, headers: list[str]) -> None:
    sheet.append(headers)
    for cell in sheet[1]:
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
    sheet.freeze_panes = "A2"


def _safe_title(text: str) -> str:
    cleaned = "".join(ch for ch in text if ch not in r"[]:*?/\\")
    return cleaned[:31] or "شرکت"


def _add_summary_sheet(workbook: Workbook, payers: list[Payer]) -> None:
    sheet = workbook.active
    sheet.title = "خلاصه شرکت‌ها"
    _write_header(
        sheet,
        ["کد", "شرکت", "صورتحساب", "بدهی دستی", "جمع بدهی", "پرداخت", "بستانکاری", "مانده"],
    )
    totals = {"invoices": 0, "debts": 0, "debit": 0, "payments": 0, "credits": 0, "credit": 0, "balance": 0}
    for payer in payers:
        sums = payer_breakdown(payer.code)
        for key in totals:
            totals[key] += sums[key]
        sheet.append(
            [
                payer.code,
                payer.name,
                sums["invoices"],
                sums["debts"],
                sums["debit"],
                sums["payments"],
                sums["credits"],
                sums["balance"],
            ]
        )
    sheet.append(
        ["", "جمع کل", totals["invoices"], totals["debts"], totals["debit"], totals["payments"], totals["credits"], totals["balance"]]
    )
    for cell in sheet[sheet.max_row]:
        cell.font = BOLD_FONT
    for row in sheet.iter_rows(min_row=2):
        for cell in row[2:]:
            cell.number_format = MONEY
    _style_sheet(sheet, [8, 32, 16, 14, 16, 16, 14, 16])


def _add_payer_sheet(workbook: Workbook, payer: Payer, is_first: bool = False) -> None:
    rows = grouped_statement_rows(payer.code)
    sums = payer_breakdown(payer.code)
    sheet_title = _safe_title(f"{payer.code} - {payer.name}")
    if is_first and len(workbook.worksheets) == 1 and workbook.active.title == "Sheet":
        sheet = workbook.active
        sheet.title = sheet_title
    else:
        sheet = workbook.create_sheet(sheet_title)

    # Title at top
    sheet.append([f"صورت گردش حساب: {payer.code} — {payer.name}"])
    sheet.merge_cells(start_row=1, start_column=1, end_row=1, end_column=7)
    sheet["A1"].font = Font(name="B Nazanin", size=13, bold=True, color="1F2937")
    sheet["A1"].alignment = Alignment(horizontal="center", vertical="center")

    sheet.append([])
    header_row = sheet.max_row + 1
    headers = ["تاریخ", "نوع سند", "شرح و توضیحات", "شماره مرجع / نامه", "بدهکار (ریال)", "بستانکار (ریال)", "مانده لحظه‌ای (ریال)"]
    sheet.append(headers)
    for cell in sheet[header_row]:
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT

    for entry in rows:
        sheet.append(
            [
                gregorian_to_persian(entry["date"]),
                entry["kind"],
                entry["description"],
                entry["reference"],
                entry["debit"],
                entry["credit"],
                entry["balance"],
            ]
        )

    # Totals row at the bottom / end of transaction table
    total_debit = sums["debit"]
    total_credit = sums["credit"]
    final_balance = sums["balance"]

    sheet.append(
        [
            "",
            "جمع کل اسناد",
            f"تعداد: {len(rows)} مورد",
            "",
            total_debit,
            total_credit,
            final_balance,
        ]
    )
    total_row = sheet.max_row
    sheet.merge_cells(start_row=total_row, start_column=2, end_row=total_row, end_column=4)
    TOTAL_FILL = PatternFill("solid", fgColor="E2E8F0")
    for cell in sheet[total_row]:
        cell.font = BOLD_FONT
        cell.fill = TOTAL_FILL

    # Summary breakdown block at the bottom of the sheet
    sheet.append([])
    sheet.append(["", "خلاصه وضعیت مانده حساب", "", "", "", "", ""])
    summary_title_row = sheet.max_row
    sheet.merge_cells(start_row=summary_title_row, start_column=2, end_row=summary_title_row, end_column=7)
    sheet.cell(row=summary_title_row, column=2).font = BOLD_FONT
    sheet.cell(row=summary_title_row, column=2).fill = PatternFill("solid", fgColor="E2E8F0")

    breakdown = [
        ("جمع فاکتورهای صادره", sums["invoices"]),
        ("جمع بدهی‌های دستی", sums["debts"]),
        ("جمع کل بدهی (بدهکاری)", sums["debit"]),
        ("جمع پرداخت‌ها و واریزی‌ها", sums["payments"]),
        ("جمع اعلامیه‌های بستانکاری", sums["credits"]),
        ("جمع کل پرداختی و بستانکاری", sums["credit"]),
        ("مانده نهایی حساب", sums["balance"]),
    ]
    for label, value in breakdown:
        sheet.append(["", label, "", "", "", "", value])
        cur_row = sheet.max_row
        sheet.merge_cells(start_row=cur_row, start_column=2, end_row=cur_row, end_column=6)
        val_cell = sheet.cell(row=cur_row, column=7)
        val_cell.value = value
        val_cell.number_format = MONEY
        val_cell.font = BOLD_FONT
        if "جمع کل" in label or "مانده نهایی" in label:
            val_cell.fill = PatternFill("solid", fgColor="F1F5F9")
            sheet.cell(row=cur_row, column=2).font = BOLD_FONT

    for row in sheet.iter_rows(min_row=header_row + 1):
        for cell in row[4:]:
            if isinstance(cell.value, (int, float)):
                cell.number_format = MONEY

    _style_sheet(sheet, [14, 14, 42, 22, 18, 18, 20])


def _add_all_transactions_sheet(workbook: Workbook, payers: list[Payer]) -> None:
    payer_map = {p.code: p.name for p in payers}
    sheet = workbook.create_sheet("ریز کل تراکنش‌ها")
    headers = [
        "کد شرکت",
        "نام شرکت",
        "تاریخ",
        "نوع سند",
        "شرح و توضیحات",
        "شماره مرجع / پیگیری",
        "بدهکار (ریال)",
        "بستانکار (ریال)",
        "مانده (ریال)",
    ]
    _write_header(sheet, headers)

    all_entries = _debit_rows(None) + _credit_rows(None)
    all_entries.sort(key=lambda item: (item["date"], item["kind"]))

    running_balance = 0
    total_debit = 0
    total_credit = 0

    for entry in all_entries:
        p_code = entry.get("payer_code", "")
        p_name = entry.get("payer_name") or payer_map.get(p_code, "")
        debit = entry["debit"]
        credit = entry["credit"]
        running_balance += debit - credit
        total_debit += debit
        total_credit += credit

        sheet.append(
            [
                p_code,
                p_name,
                gregorian_to_persian(entry["date"]),
                entry["kind"],
                entry["description"],
                entry["reference"],
                debit,
                credit,
                running_balance,
            ]
        )

    sheet.append(
        [
            "",
            "جمع کل اسناد",
            "",
            "",
            "",
            "",
            total_debit,
            total_credit,
            running_balance,
        ]
    )
    for cell in sheet[sheet.max_row]:
        cell.font = BOLD_FONT
    for row in sheet.iter_rows(min_row=2):
        for cell in row[6:]:
            cell.number_format = MONEY
    _style_sheet(sheet, [10, 28, 14, 14, 45, 22, 18, 18, 18])


def build_statement_workbook(payer_code: str | None = None) -> tuple[bytes, str]:
    """Return (xlsx bytes, suggested filename). ``payer_code`` limits the file."""
    if payer_code:
        payer = Payer.objects.filter(code=payer_code).first()
        if payer is None:
            payer = Payer.objects.filter(name=payer_code).first()
        if payer is None:
            raise ValueError("شرکت موردنظر پیدا نشد.")
        title = f"صورت وضعیت {payer.code} - {payer.name}"
        workbook = Workbook()
        # Single company workbook: The detailed transaction ledger is Sheet 1 directly!
        _add_payer_sheet(workbook, payer, is_first=True)
    else:
        payers = list(Payer.objects.all().order_by("code"))
        title = "صورت وضعیت شرکت‌ها"
        workbook = Workbook()
        _add_summary_sheet(workbook, payers)
        _add_all_transactions_sheet(workbook, payers)
        for payer in payers:
            _add_payer_sheet(workbook, payer)

    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue(), f"{title}.xlsx"
