"""Page → guide map for the «راهنمای این صفحه» (؟) help button.

Keys are frontend routes. A path matches a key when it equals the key or starts
with ``key + "/"`` (detail pages inherit the guide of their list page). The
longest matching key wins. Settings tabs are keyed by ``?tab=<id>``.
"""

from __future__ import annotations

SETTINGS_TAB_GUIDES: dict[str, list[str]] = {
    "modules": ["settings.modules"],
    "users": ["settings.users"],
    "branding": ["settings.branding"],
    "launcher": ["settings.launcher"],
    "letterhead": ["settings.letterhead"],
    "org": ["settings.org"],
    "secretariats": ["settings.secretariats"],
    "sms": ["settings.sms"],
    "fonts": ["settings.fonts"],
    "report-design": ["settings.report-designer"],
    "updates": ["settings.updates"],
}

SETTINGS_SUBPAGES: list[tuple[str, list[str]]] = [
    ("/erp/settings/users", ["settings.users"]),
    ("/erp/settings/org", ["settings.org"]),
    ("/erp/settings/ai", ["settings.ai"]),
    ("/erp/settings/sso", ["settings.sso"]),
]

LAUNCHER_GUIDES = [
    "launcher.view-launcher",
    "launcher.open-office",
    "launcher.role-admin",
    "launcher.role-finance",
    "launcher.role-sales",
    "launcher.role-shareholder",
]

PAGE_GUIDES: list[tuple[str, list[str]]] = [
    ("/erp/billing/issue", ["finance.issue-invoice"]),
    ("/erp/billing/invoices", ["finance.invoices-list"]),
    ("/erp/billing/payments", ["finance.payments-list", "finance.register-payment"]),
    ("/erp/billing/payers", ["finance.add-customer", "finance.edit-customer"]),
    ("/erp/billing/suppliers", ["finance.add-supplier", "finance.edit-supplier"]),
    ("/erp/billing/services", ["finance.add-service"]),
    ("/erp/billing", ["finance.billing-dashboard"]),
    ("/erp/crm/leads", ["crm.leads-list", "crm.add-lead"]),
    ("/erp/crm/opportunities", ["crm.add-opportunity"]),
    ("/erp/crm/activities", ["crm.add-activity"]),
    ("/erp/crm/campaigns", ["crm.add-campaign"]),
    (
        "/erp/crm/sms",
        [
            "crm.sms-single",
            "crm.sms-bulk-manual",
            "crm.sms-bulk-excel",
            "crm.sms-bulk-crm",
            "crm.sms-settings",
        ],
    ),
    ("/erp/crm", ["crm.dashboard-overview"]),
    (
        "/erp/office/correspondence",
        ["office.correspondence-list", "office.new-letter-register", "office.refer-letter"],
    ),
    ("/erp/office/circulars", ["office.register-circular"]),
    ("/erp/office/operational-docs", ["office.register-operational-doc"]),
    ("/erp/office/reminders", ["office.calendar-event"]),
    ("/erp/office/boards", ["office.task-board"]),
    ("/erp/office/contracts", ["office.contracts-list", "office.register-contract"]),
    ("/erp/office/leave", ["office.leave-request"]),
    ("/erp/office/missions", ["office.mission-request"]),
    ("/erp/office/calendar", ["office.calendar-event", "office.meeting-followup"]),
    ("/erp/office/meetings", ["office.meeting-minutes", "office.meeting-followup"]),
    ("/erp/office", ["office.workbench"]),
    ("/erp/notifications", ["notifications.guide"]),
    ("/orbit", ["orbit.messenger", "orbit.search-conversations"]),
    ("/dashboards", ["bi.dashboards-list", "bi.open-sales-dashboard"]),
]

_PAGE_GUIDES_SORTED = sorted(PAGE_GUIDES, key=lambda item: len(item[0]), reverse=True)


def _normalize(path: str) -> str:
    clean = "/" + str(path or "/").split("?")[0].strip("/")
    return clean


def guides_for_page(path: str, tab: str = "") -> list[str]:
    """Return the ordered guide ids for a page, before access filtering."""
    clean = _normalize(path)

    if clean in ("/", "/launcher"):
        return list(LAUNCHER_GUIDES)

    if clean == "/erp/settings":
        return list(SETTINGS_TAB_GUIDES.get((tab or "modules").strip(), []))
    for prefix, ids in SETTINGS_SUBPAGES:
        if clean == prefix or clean.startswith(prefix + "/"):
            return list(ids)

    for prefix, ids in _PAGE_GUIDES_SORTED:
        if clean == prefix or clean.startswith(prefix + "/"):
            return list(ids)

    return []
