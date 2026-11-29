from django.db import migrations


VIEW_SQL = """
CREATE OR REPLACE VIEW billing_customer_financial_summary AS
SELECT
    p.code AS payer_code,
    p.name AS payer_name,
    p.customer_type AS customer_type,
    p.is_active AS is_active,
    COALESCE(inv.total, 0)::bigint AS invoices_total,
    COALESCE(md.total, 0)::bigint AS manual_debts_total,
    (COALESCE(inv.total, 0) + COALESCE(md.total, 0))::bigint AS total_purchase,
    COALESCE(pay.total, 0)::bigint AS payments_total,
    COALESCE(cr.total, 0)::bigint AS credits_total,
    (COALESCE(pay.total, 0) + COALESCE(cr.total, 0))::bigint AS total_payment,
    ((COALESCE(inv.total, 0) + COALESCE(md.total, 0)) - (COALESCE(pay.total, 0) + COALESCE(cr.total, 0)))::bigint AS balance,
    COALESCE(inv.cnt, 0)::integer AS invoice_count,
    COALESCE(pay.cnt, 0)::integer AS payment_count
FROM billing_payer p
LEFT JOIN (
    SELECT payer_code, SUM(amount) AS total, COUNT(*) AS cnt
    FROM billing_invoice
    WHERE reversed_at IS NULL
    GROUP BY payer_code
) inv ON inv.payer_code = p.code
LEFT JOIN (
    SELECT payer_code, SUM(amount) AS total
    FROM billing_manualdebt
    GROUP BY payer_code
) md ON md.payer_code = p.code
LEFT JOIN (
    SELECT payer_code, SUM(amount) AS total, COUNT(*) AS cnt
    FROM billing_payment
    GROUP BY payer_code
) pay ON pay.payer_code = p.code
LEFT JOIN (
    SELECT payer_code, SUM(amount) AS total
    FROM billing_credit
    GROUP BY payer_code
) cr ON cr.payer_code = p.code;
"""


class Migration(migrations.Migration):

    dependencies = [
        ("billing", "0015_approvalrequest_payment_reminder_at_and_more"),
    ]

    operations = [
        migrations.RunSQL(
            sql=VIEW_SQL,
            reverse_sql="DROP VIEW IF EXISTS billing_customer_financial_summary;",
        ),
    ]
