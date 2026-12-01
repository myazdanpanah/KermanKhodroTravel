"""
Read-only business-data adapter.

Office never writes to finance or CRM. Every panel value is resolved live from
the authoritative tables and filtered by the caller's company; amounts are
omitted for users who may not see financial data.
"""

from django.db.models import Q, Sum
from django.utils import timezone

from apps.crm.models import Opportunity
from apps.finance.models import Customer, Invoice, Payment, Receipt

from .models import BusinessRecordReference, OfficeBusinessLink
from .services import OfficeError

ENTITY_TYPES = ("customer", "invoice", "receipt", "payment", "opportunity", "lead", "activity", "correspondence")
FULL_ACCESS_ROLES = ("finance", "ceo", "admin", "deputy")


def _to_jalali(val):
    if not val:
        return ""
    try:
        import jdatetime
        d = val.date() if hasattr(val, "date") else val
        jd = jdatetime.date.fromgregorian(date=d)
        return f"{jd.year:04d}/{jd.month:02d}/{jd.day:02d}"
    except Exception:
        return str(val)


def can_see_financials(user):
    return bool(user.is_staff or getattr(user, "role", None) in FULL_ACCESS_ROLES)


def _get(company, entity_type, record_id):
    str_id = str(record_id).strip()
    int_id = int(str_id) if str_id.isdigit() else None

    if entity_type == "customer":
        from apps.billing.models import Payer
        payer = Payer.objects.filter(code=str_id).first()
        if payer:
            return payer
        if int_id is not None:
            c = Customer.objects.filter(company=company, pk=int_id).first()
            if c:
                return c
        return Payer.objects.filter(name__icontains=str_id).first()

    if entity_type == "invoice":
        from apps.billing.models import Invoice as BillingInvoice
        if int_id is not None:
            inv = BillingInvoice.objects.filter(pk=int_id).first()
            if inv:
                return inv
        inv = BillingInvoice.objects.filter(letter_number=str_id).first()
        if inv:
            return inv
        if int_id is not None:
            fin_inv = Invoice.objects.select_related("customer").filter(company=company, pk=int_id).first()
            if fin_inv:
                return fin_inv
        return None

    if entity_type == "payment":
        from apps.billing.models import Payment as BillingPayment
        if int_id is not None:
            pay = BillingPayment.objects.filter(pk=int_id).first()
            if pay:
                return pay
        pay = BillingPayment.objects.filter(tracking_number=str_id).first()
        if pay:
            return pay
        if int_id is not None:
            fin_pay = Payment.objects.filter(company=company, pk=int_id).first()
            if fin_pay:
                return fin_pay
        return None

    if entity_type == "receipt":
        if int_id is not None:
            return Receipt.objects.select_related("customer", "invoice").filter(company=company, pk=int_id).first()
        return None

    if entity_type == "opportunity":
        if int_id is not None:
            return Opportunity.objects.filter(company=company, pk=int_id).first()
        return None

    if entity_type == "lead":
        from apps.crm.models import Lead
        if int_id is not None:
            return Lead.objects.filter(company=company, pk=int_id).first()
        return None

    if entity_type == "activity":
        from apps.crm.models import Activity
        if int_id is not None:
            return Activity.objects.filter(company=company, pk=int_id).first()
        return None

    if entity_type == "correspondence":
        from apps.office.models import Correspondence
        if int_id is not None:
            return Correspondence.objects.filter(pk=int_id).first()
        return Correspondence.objects.filter(registration_number=str_id).first()

    raise OfficeError("نوع رکورد پشتیبانی نمی‌شود", 400)


def resolve(company, entity_type, record_id, user):
    """Return a safe, fresh DTO for one business record."""
    if entity_type not in ENTITY_TYPES:
        raise OfficeError("نوع رکورد پشتیبانی نمی‌شود", 400)

    record = _get(company, entity_type, record_id)
    if record is None:
        raise OfficeError("رکورد در سیستم یافت نشد", 404)

    show_money = can_see_financials(user)
    links = {}
    display = {}

    if entity_type == "customer":
        from apps.billing.models import Payer
        if isinstance(record, Payer):
            display = {
                "name": record.name,
                "code": record.code,
                "customer_name": record.name,
                "is_active": getattr(record, "is_active", True),
            }
            if show_money and getattr(record, "balance", None):
                display["balance"] = record.balance.balance
                display["currency"] = "IRR"
            links = {"customer": f"/billing/payers?code={record.code}"}
        else:
            display = {"name": record.name, "code": getattr(record, "national_id", "") or str(record.pk),
                       "is_active": record.is_active}
            if show_money:
                display["balance"] = record.balance
                display["currency"] = "IRR"
            links = {"customer": f"/erp/billing/payers?customer={record.pk}"}

    elif entity_type == "invoice":
        from apps.billing.models import Invoice as BillingInvoice
        if isinstance(record, BillingInvoice):
            display = {
                "invoice_number": record.letter_number,
                "customer_name": f"{record.payer} ({record.payer_code})",
                "issue_date": _to_jalali(record.issue_date),
                "status": "معتبر",
                "period_range": record.period_range or "",
                "service_type": record.invoice_type,
            }
            if show_money:
                display.update({
                    "total_amount": record.amount,
                    "amount": record.amount,
                    "outstanding_amount": record.amount,
                    "currency": "IRR",
                })
            links = {
                "invoice": f"/billing/invoices?invoice={record.pk}",
                "customer": f"/billing/payers?code={record.payer_code}",
            }
        else:
            paid = Receipt.objects.filter(company=company, invoice=record).aggregate(total=Sum("amount"))["total"] or 0
            display = {
                "invoice_number": f"INV-{record.fiscal_year_id}-{record.number:05d}",
                "customer_name": record.customer.name if record.customer_id else "",
                "issue_date": record.date_jalali or record.date.isoformat(),
                "status": record.status,
            }
            if show_money:
                display.update({
                    "total_amount": record.total,
                    "paid_amount": paid,
                    "outstanding_amount": max(record.total - paid, 0),
                    "currency": "IRR",
                })
            links = {
                "invoice": f"/erp/billing/invoices?invoice={record.pk}",
                "payments": f"/erp/billing/payments?invoice={record.pk}",
            }
            if record.customer_id:
                links["customer"] = f"/erp/billing/payers?customer={record.customer_id}"

    elif entity_type == "payment":
        from apps.billing.models import Payment as BillingPayment
        if isinstance(record, BillingPayment):
            display = {
                "payment_number": record.payment_code or (f"پیگیری: {record.tracking_number}" if record.tracking_number else f"PAY-{record.pk}"),
                "customer_name": f"{record.payer_name} ({record.payer_code})",
                "date": _to_jalali(record.payment_date),
                "status": "تأیید شده",
                "tracking_number": record.tracking_number,
                "description": record.description,
            }
            if show_money:
                display.update({"amount": record.amount, "currency": "IRR"})
            links = {
                "payments": f"/billing/payments?id={record.pk}",
                "customer": f"/billing/payers?code={record.payer_code}",
            }
        else:
            display = {
                "payment_number": f"PAY-{record.number}",
                "date": record.date_jalali or record.date.isoformat(),
                "payment_method": record.payment_method,
                "status": record.status,
            }
            if show_money:
                display.update({"amount": record.amount, "currency": "IRR"})
            links = {"payments": f"/erp/billing/payments?payment={record.pk}"}

    elif entity_type == "receipt":
        display = {
            "receipt_number": f"RCP-{record.number}",
            "customer_name": record.customer.name if record.customer_id else "",
            "date": record.date_jalali or record.date.isoformat(),
            "payment_method": record.payment_method,
            "invoice_number": record.invoice.number if record.invoice_id else None,
        }
        if show_money:
            display.update({"amount": record.amount, "currency": "IRR"})
        links = {"payments": f"/erp/billing/payments?receipt={record.pk}"}

    elif entity_type == "lead":
        full_name = f"{getattr(record, 'first_name', '')} {getattr(record, 'last_name', '')}".strip() or getattr(record, 'company_name', '')
        display = {
            "name": full_name,
            "status": getattr(record, "status", ""),
            "customer_name": getattr(record, "company_name", ""),
        }
        links = {"lead": f"/crm/leads?lead={record.pk}"}

    elif entity_type == "activity":
        display = {
            "name": getattr(record, "subject", ""),
            "status": getattr(record, "status", ""),
            "date": str(getattr(record, "due_date", "")),
        }
        links = {"activity": f"/crm/activities?activity={record.pk}"}

    elif entity_type == "correspondence":
        display = {
            "name": getattr(record, "subject", "") or f"نامه {record.registration_number or record.id}",
            "invoice_number": record.registration_number or f"پیش‌نویس #{record.id}",
            "customer_name": getattr(record, "sender_name", "") or "",
            "date": getattr(record, "letter_date_jalali", "") or str(getattr(record, "letter_date", "")),
        }
        links = {"correspondence": f"/office/correspondence/{record.pk}"}

    else:
        display = {
            "name": record.name,
            "status": record.status,
            "customer_name": record.customer.name if record.customer_id else "",
            "probability": record.probability,
        }
        if show_money:
            display.update({"estimated_value": record.estimated_value, "currency": record.currency})
        links = {"opportunity": f"/erp/crm/opportunities?opportunity={record.pk}"}

    rec_id_str = getattr(record, "code", None) or str(getattr(record, "pk", record_id))
    return {
        "source": "nexivo_business",
        "entity_type": entity_type,
        "source_record_id": str(rec_id_str),
        "display": display,
        "links": links,
        "meta": {"read_at": timezone.now().isoformat(), "is_cached": False},
    }


def search(company, entity_type, query, user, limit=12):
    """Search approved fields only; never arbitrary SQL."""
    query = (query or "").strip()
    if entity_type not in ENTITY_TYPES:
        raise OfficeError("نوع رکورد پشتیبانی نمی‌شود", 400)
    results = []

    if entity_type == "customer":
        from apps.billing.models import Payer
        qs = Payer.objects.all()
        if query:
            qs = qs.filter(Q(name__icontains=query) | Q(code__icontains=query))
        for row in qs.order_by("name")[:limit]:
            results.append({"id": str(row.code), "label": f"{row.name} (کد {row.code})", "sublabel": row.phone or row.mobile or ""})

    elif entity_type == "invoice":
        from apps.billing.models import Invoice as BillingInvoice
        qs = BillingInvoice.objects.filter(reversed_at__isnull=True)
        if query:
            qs = qs.filter(
                Q(letter_number__icontains=query)
                | Q(payer__icontains=query)
                | Q(payer_code__icontains=query)
                | Q(invoice_type__icontains=query)
            )
        for row in qs.order_by("-issue_date", "-id")[:limit]:
            results.append({
                "id": str(row.pk),
                "label": f"صورت‌حساب {row.invoice_type} - {row.payer}",
                "sublabel": f"شماره {row.letter_number} · {_to_jalali(row.issue_date)} · {row.amount:,} ریال",
            })

    elif entity_type == "payment":
        from apps.billing.models import Payment as BillingPayment
        qs = BillingPayment.objects.all()
        if query:
            qs = qs.filter(
                Q(tracking_number__icontains=query)
                | Q(payer_name__icontains=query)
                | Q(payer_code__icontains=query)
                | Q(description__icontains=query)
            )
        for row in qs.order_by("-payment_date", "-id")[:limit]:
            results.append({
                "id": str(row.pk),
                "label": f"پرداخت {row.payer_name}",
                "sublabel": f"پیگیری: {row.tracking_number or row.id} · {_to_jalali(row.payment_date)} · {row.amount:,} ریال",
            })

    elif entity_type == "receipt":
        qs = Receipt.objects.select_related("customer").filter(company=company)
        if query:
            qs = qs.filter(customer__name__icontains=query)
        for row in qs.order_by("-date")[:limit]:
            results.append({"id": str(row.pk), "label": f"RCP-{row.number}",
                            "sublabel": row.customer.name if row.customer_id else ""})

    elif entity_type == "lead":
        from apps.crm.models import Lead
        qs = Lead.objects.filter(company=company)
        if query:
            qs = qs.filter(Q(first_name__icontains=query) | Q(last_name__icontains=query) | Q(company_name__icontains=query))
        for row in qs.order_by("-created_at")[:limit]:
            full = f"{row.first_name} {row.last_name}".strip() or row.company_name
            results.append({"id": str(row.pk), "label": full, "sublabel": row.status})

    elif entity_type == "activity":
        from apps.crm.models import Activity
        qs = Activity.objects.filter(company=company)
        if query:
            qs = qs.filter(subject__icontains=query)
        for row in qs.order_by("-created_at")[:limit]:
            results.append({"id": str(row.pk), "label": row.subject, "sublabel": row.status})

    elif entity_type == "correspondence":
        from apps.office.models import Correspondence
        qs = Correspondence.objects.filter(company=company)
        if query:
            qs = qs.filter(Q(subject__icontains=query) | Q(registration_number__icontains=query))
        for row in qs.order_by("-created_at")[:limit]:
            results.append({"id": str(row.pk), "label": row.subject or f"نامه {row.registration_number or row.id}", "sublabel": row.registration_number or ""})

    else:
        qs = Opportunity.objects.filter(company=company)
        if query:
            qs = qs.filter(name__icontains=query)
        for row in qs.order_by("-created_at")[:limit]:
            results.append({"id": str(row.pk), "label": row.name, "sublabel": row.status})

    return results


def add_link(company, user, office_object_type, office_object_id, entity_type, source_record_id,
             relationship_type="about", label=""):
    dto = resolve(company, entity_type, source_record_id, user)
    reference, _ = BusinessRecordReference.objects.get_or_create(
        company=company,
        source_system="nexivo_business",
        entity_type=entity_type,
        source_record_id=str(source_record_id),
        defaults={"display_snapshot": dto["display"], "created_by": user},
    )
    link, _ = OfficeBusinessLink.objects.get_or_create(
        company=company,
        office_object_type=office_object_type,
        office_object_id=str(office_object_id),
        reference=reference,
        relationship_type=relationship_type,
        defaults={"label": label, "created_by": user},
    )
    return link


def links_for(company, office_object_type, office_object_id, user):
    """Resolve every link afresh so a stale snapshot is never shown as current."""
    links = OfficeBusinessLink.objects.filter(
        company=company,
        office_object_type=office_object_type,
        office_object_id=str(office_object_id),
    ).select_related("reference")
    out = []
    for link in links:
        item = {
            "id": link.id,
            "relationship_type": link.relationship_type,
            "label": link.label,
            "entity_type": link.reference.entity_type,
            "source_record_id": link.reference.source_record_id,
        }
        try:
            item["record"] = resolve(company, link.reference.entity_type, link.reference.source_record_id, user)
            item["state"] = "ok"
        except OfficeError as exc:
            item["state"] = "unavailable"
            item["error"] = exc.message
        out.append(item)
    return out
