"""Role and permission gate for the Training Center.

A guide is visible to a user only when:

1. the Training Center module itself is enabled for the user, and
2. the user's role is listed in the guide's ``audience.roles``, and
3. the user can really open the module/page the guide documents.

The module rules mirror ``getFilteredNavSections`` in
``frontend/src/lib/erpNavigation.ts`` and ``get_accessible_modules`` in
``apps.accounts.serializers`` — the same checks that hide the menu items.
"""

from __future__ import annotations

from apps.accounts.serializers import UserSerializer
from apps.billing.permissions import has_perm

TRAINING_MODULE = "training"

# Roles defined in User.ROLE_CHOICES. Any other role value is a CustomRole.
BUILTIN_ROLES = frozenset({"finance", "sales", "deputy", "ceo", "admin", "shareholder", "chairman"})

# Guides for shared pages that every signed-in user can open.
OPEN_MODULES = {"authentication", "launcher", "notifications", "training"}


def is_system_admin(user) -> bool:
    return bool(getattr(user, "is_superuser", False) or getattr(user, "role", "") == "admin")


def accessible_modules(user) -> set[str]:
    return set(UserSerializer().get_accessible_modules(user) or [])


def can_use_training_center(user) -> bool:
    if not user or not getattr(user, "is_authenticated", False):
        return False
    return TRAINING_MODULE in accessible_modules(user)


def _user_roles(user) -> set[str]:
    role = str(getattr(user, "role", "") or "")
    roles = {role}
    if is_system_admin(user):
        roles.add("admin")
    if role and role not in BUILTIN_ROLES:
        # Guides list only built-in role names, so a custom role would match
        # nothing. Skip the role-name filter and let module access decide.
        roles |= BUILTIN_ROLES
    return {r for r in roles if r}


def can_access_module(user, module: str, modules: set[str] | None = None, admin: bool | None = None) -> bool:
    """Can this user open the module that a guide belongs to?"""
    modules = modules if modules is not None else accessible_modules(user)
    admin = is_system_admin(user) if admin is None else admin
    role = getattr(user, "role", "")

    if module in OPEN_MODULES:
        return True
    if module == "settings":
        # Settings pages are System Administrator only (SystemAdminRoute).
        return admin
    if module in ("finance", "billing"):
        if not ({"finance", "billing"} & modules):
            return False
        return admin or role in ("ceo", "finance") or has_perm(user, "can_view")
    if module == "crm":
        if "crm" not in modules:
            return False
        return (
            admin
            or role in ("ceo", "sales")
            or getattr(user, "department", "") == "sales"
            or has_perm(user, "can_crm_view")
        )
    if module == "office":
        return "office" in modules or role in ("shareholder", "chairman")
    if module in ("bi_dashboard", "bi"):
        return "bi_dashboard" in modules or "bi" in modules
    if module in ("orbit", "messaging"):
        return "orbit" in modules or "messaging" in modules
    # Unknown/future modules: hide rather than guess.
    return False


def _extra_guide_check(user, scenario_id: str, admin: bool) -> bool:
    """Per-page checks that are narrower than the module (e.g. issuing invoices)."""
    if scenario_id == "finance.issue-invoice":
        return admin or getattr(user, "role", "") == "ceo" or has_perm(user, "can_issue")
    if scenario_id == "finance.add-service":
        # Services page is wrapped in SystemAdminRoute.
        return admin
    return True


def guide_visible_to(user, guide, *, modules: set[str] | None = None, admin: bool | None = None) -> bool:
    if not user or not getattr(user, "is_authenticated", False):
        return False
    if guide is None:
        return False
    modules = modules if modules is not None else accessible_modules(user)
    admin = is_system_admin(user) if admin is None else admin
    if TRAINING_MODULE not in modules:
        return False
    roles = {str(role) for role in (guide.roles or [])}
    if roles and not (roles & _user_roles(user)):
        return False
    if not can_access_module(user, guide.module, modules=modules, admin=admin):
        return False
    return _extra_guide_check(user, guide.scenario_id, admin)
