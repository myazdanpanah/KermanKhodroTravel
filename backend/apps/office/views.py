"""Nexivo Office — correspondence, workbench and business-link APIs."""

from django.db.models import F, Q
from django.http import FileResponse
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.accounts.models import Division, Team, User
from apps.accounts.permissions import RequireModule
from apps.core.responses import (
    business_rule_error,
    forbidden_response,
    validation_error_response,
    not_found_response,
    success_response,
)

from . import business
from .models import Contract, Correspondence, LetterTemplate, OfficeReminder, OfficeTag, Secretariat, SecretariatMember
from .serializers import (
    AttachmentSerializer,
    CommentSerializer,
    ContractCreateSerializer,
    ContractSerializer,
    CorrespondenceCreateSerializer,
    CorrespondenceDetailSerializer,
    CorrespondenceListSerializer,
    DraftUpdateSerializer,
    LetterTemplateSerializer,
    OfficeReminderCreateSerializer,
    OfficeReminderSerializer,
    OfficeTagSerializer,
    SecretariatNumberingSerializer,
    SecretariatSerializer,
)
from .services import (
    OfficeError,
    add_attachment,
    can_edit_draft,
    add_comment,
    can_register_letter,
    archive_correspondence,
    can_manage_attachments,
    can_open,
    can_view_all_tags_and_circulars,
    create_contract,
    create_correspondence,
    delete_attachment,
    delete_correspondence,
    is_privileged,
    is_secretariat_member,
    log_action,
    mark_read,
    refer_correspondence,
    register_correspondence,
    reply_to_correspondence,
    update_draft,
    visible_correspondence,
    visible_tags,
)

_OfficePerm = RequireModule.for_module("office")()


def _gate(request):
    if not _OfficePerm.has_permission(request, None):
        return forbidden_response("Module 'office' is not enabled")
    if not request.user.company_id:
        return forbidden_response("User is not attached to a company")
    return None


def _fail(exc):
    return business_rule_error(exc.message) if exc.status == 400 else Response(
        {"success": False, "message": exc.message, "data": None, "errors": []},
        status=exc.status,
    )


def _letter(request, pk):
    letter = visible_correspondence(request.user).filter(pk=pk).first()
    if letter is None:
        return None, not_found_response("نامه یافت نشد")
    if not can_open(request.user, letter):
        return None, forbidden_response("دسترسی به این نامه مجاز نیست")
    return letter, None


def _base_queryset(user):
    qs = visible_correspondence(user).select_related("secretariat", "owner", "sender_user")
    if not is_privileged(user):
        qs = qs.filter(
            Q(confidentiality__in=["normal", "confidential"])
            | Q(created_by=user)
            | Q(owner=user)
            | Q(recipients__recipient_user=user)
        )
    return qs.distinct()


def _bucket(user, bucket):
    qs = _base_queryset(user)
    if bucket == "drafts":
        return qs.filter(registration_status="draft", archived_at__isnull=True)
    if bucket == "archived":
        return qs.filter(archived_at__isnull=False)
    qs = qs.filter(archived_at__isnull=True)
    if bucket in ("inbox", "all"):
        return qs
    if bucket == "action":
        return qs.filter(
            Q(recipients__recipient_user=user, recipients__delivery_type="action_required")
            | Q(routes__to_user=user, routes__route_status="pending")
        )
    if bucket == "approvals":
        return qs.filter(routes__to_user=user, routes__route_type__in=["review", "signature"],
                         routes__route_status="pending")
    if bucket == "sent":
        return qs.filter(Q(created_by=user) | Q(sender_user=user))
    if bucket == "cc":
        return qs.filter(recipients__recipient_user=user,
                         recipients__delivery_type__in=["cc", "information", "bcc"])
    if bucket == "overdue":
        return qs.filter(due_at__lt=timezone.now()).exclude(current_status__in=["closed", "answered"])
    if bucket == "referred":
        return qs.filter(routes__from_user=user)
    return qs.none()


@api_view(["GET"])
def workbench(request):
    gate = _gate(request)
    if gate:
        return gate
    buckets = {}
    for bucket in ("inbox", "action", "approvals", "sent", "cc", "overdue", "drafts", "archived"):
        buckets[bucket] = _bucket(request.user, bucket).distinct().count()

    # The dashboard also reports the letter books and what still awaits the user.
    active = _base_queryset(request.user).filter(archived_at__isnull=True)
    types = {
        key: active.filter(correspondence_type=key).distinct().count()
        for key in ("incoming", "outgoing", "internal")
    }
    unread = (
        active.filter(
            recipients__recipient_user=request.user,
            recipients__delivery_status__in=["pending", "delivered"],
        )
        .distinct()
        .count()
    )
    return success_response(data={
        "buckets": buckets,
        "types": types,
        "unread": unread,
        "total": active.distinct().count(),
        "generated_at": timezone.now().isoformat(),
    })


@api_view(["GET"])
def workbench_list(request):
    gate = _gate(request)
    if gate:
        return gate
    bucket = request.query_params.get("bucket", "inbox")
    qs = _bucket(request.user, bucket).order_by("-created_at")[:200]
    return success_response(data=CorrespondenceListSerializer(qs, many=True, context={"request": request}).data,
                            meta={"bucket": bucket})


@api_view(["GET", "POST"])
def correspondence_list(request):
    gate = _gate(request)
    if gate:
        return gate
    if request.method == "GET":
        qs = _base_queryset(request.user)
        params = request.query_params
        if params.get("type"):
            qs = qs.filter(correspondence_type=params["type"])
        if params.get("status"):
            qs = qs.filter(current_status=params["status"])
        if params.get("priority"):
            qs = qs.filter(priority=params["priority"])
        if params.get("registration_status"):
            qs = qs.filter(registration_status=params["registration_status"])
        allowed_tags = visible_tags(request.user)
        if params.get("tag"):
            tag_val = params["tag"].strip()
            if tag_val.isdigit():
                qs = qs.filter(tags__in=allowed_tags, tags__id=int(tag_val))
            else:
                t_latin = tag_val.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يك", "01234567890123456789یک"))
                t_persian = t_latin.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))
                t_cond = Q()
                for tv in dict.fromkeys([tag_val, t_latin, t_persian]):
                    t_cond |= Q(tags__name__icontains=tv)
                qs = qs.filter(tags__in=allowed_tags).filter(t_cond)
        if params.get("archived") != "true":
            qs = qs.filter(archived_at__isnull=True)
        if params.get("q"):
            q_val = params["q"].strip()
            q_latin = q_val.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
            q_persian = q_latin.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))
            q_cond = Q()
            for qv in dict.fromkeys([q_val, q_latin, q_persian]):
                q_cond |= (
                    Q(subject__icontains=qv)
                    | Q(registration_number__icontains=qv)
                    | Q(body__icontains=qv)
                    | Q(tags__in=allowed_tags, tags__name__icontains=qv)
                )
            qs = qs.filter(q_cond)
        if params.get("due_before"):
            qs = qs.filter(due_at__lte=params["due_before"])
        qs = qs.distinct().order_by(F("registered_at").desc(nulls_last=True), "-created_at")[:200]
        return success_response(data=CorrespondenceListSerializer(qs, many=True, context={"request": request}).data)

    serializer = CorrespondenceCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = dict(serializer.validated_data)
    recipients = data.pop("recipients", [])
    try:
        letter = create_correspondence(request.user, data, recipients=recipients)
    except OfficeError as exc:
        if exc.status == 403:
            return forbidden_response(exc.message)
        return business_rule_error(exc.message)
    letter = CorrespondenceDetailSerializer(letter, context={"request": request}).data
    return success_response(data=letter, message="پیش‌نویس نامه ایجاد شد", http_status_code=201)


@api_view(["GET", "PATCH"])
def correspondence_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error

    if request.method == "GET":
        mark_read(letter, request.user)
        payload = CorrespondenceDetailSerializer(letter, context={"request": request}).data
        payload["business_links"] = business.links_for(letter.company, "correspondence", letter.id, request.user)
        payload["can_edit"] = can_edit_draft(letter, request.user)
        payload["can_manage_attachments"] = can_manage_attachments(request.user, letter)
        payload["can_delete"] = bool(
            is_privileged(request.user)
            or is_secretariat_member(request.user, letter.secretariat_id, require_register=True)
        )
        return success_response(data=payload)

    serializer = DraftUpdateSerializer(data=request.data, partial=True)
    if not serializer.is_valid():
        field_errors = {field: errors[0] for field, errors in serializer.errors.items()}
        return validation_error_response("اطلاعات نامه معتبر نیست", field_errors)
    try:
        letter = update_draft(letter, request.user, dict(serializer.validated_data))
    except OfficeError as exc:
        return _fail(exc)
    return success_response(data=CorrespondenceDetailSerializer(letter, context={"request": request}).data, message="پیش‌نویس به‌روزرسانی شد")


@api_view(["POST"])
def correspondence_register(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    if not can_register_letter(request.user, letter):
        return forbidden_response("ثبت نامه فقط برای اعضای مجاز دبیرخانه است")
    try:
        letter = register_correspondence(letter, request.user, year=request.data.get("year"))
    except OfficeError as exc:
        return _fail(exc)
    return success_response(
        data=CorrespondenceDetailSerializer(letter, context={"request": request}).data,
        message=f"نامه با شماره {letter.registration_number} ثبت شد",
    )


@api_view(["POST"])
def correspondence_refer(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    try:
        refer_correspondence(letter, request.user, request.data)
    except OfficeError as exc:
        return _fail(exc)
    return success_response(data=CorrespondenceDetailSerializer(letter, context={"request": request}).data, message="نامه ارجاع شد")


@api_view(["POST"])
def correspondence_reply(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    try:
        reply = reply_to_correspondence(letter, request.user, request.data.get("body", ""),
                                        request.data.get("subject", ""))
    except OfficeError as exc:
        return _fail(exc)
    return success_response(data=CorrespondenceDetailSerializer(reply).data, message="پاسخ ثبت شد",
                            http_status_code=201)


@api_view(["POST"])
def correspondence_archive(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    if not (is_privileged(request.user) or letter.owner_id == request.user.id
            or letter.created_by_id == request.user.id):
        return forbidden_response("بایگانی نامه فقط توسط مسئول یا سازنده آن مجاز است")
    try:
        archive_correspondence(letter, request.user, request.data.get("note", ""))
    except OfficeError as exc:
        return _fail(exc)
    return success_response(data=CorrespondenceDetailSerializer(letter, context={"request": request}).data, message="نامه بایگانی شد")


@api_view(["GET", "POST"])
def correspondence_comments(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    if request.method == "GET":
        return success_response(data=CommentSerializer(letter.comments.all(), many=True).data)
    try:
        comment = add_comment(letter, request.user, request.data.get("body", ""),
                              request.data.get("is_internal", True))
    except OfficeError as exc:
        return _fail(exc)
    return success_response(data=CommentSerializer(comment).data, message="یادداشت ثبت شد",
                            http_status_code=201)


@api_view(["GET"])
def correspondence_timeline(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    events = []
    seen_downloads = set()
    for action in letter.actions.select_related("actor"):
        # A referral is already represented by its route; do not show it twice.
        if action.action == "referred":
            continue
        if action.action == "attachment_downloaded":
            att_id = (action.metadata or {}).get("attachment_id")
            if att_id:
                if att_id in seen_downloads:
                    continue
                seen_downloads.add(att_id)
        events.append({
            "kind": "action", "action": action.action,
            "actor": action.actor.get_full_name() if action.actor_id else "",
            "note": action.note, "metadata": action.metadata, "at": action.created_at,
        })
    for route in letter.routes.select_related("from_user", "to_user", "to_team", "to_division"):
        from_name = (route.from_user.get_full_name() or route.from_user.username) if route.from_user else "سیستم"
        to_name = ""
        if route.to_user:
            to_name = route.to_user.get_full_name() or route.to_user.username
        elif route.to_team:
            to_name = f"تیم {route.to_team.name}"
        elif route.to_division:
            to_name = f"واحد {route.to_division.name}"

        events.append({
            "kind": "route",
            "action": f"ارجاع ({route.get_route_type_display()})",
            "operation": route.get_route_type_display(),
            "route_type": route.route_type,
            "actor": from_name,
            "from_user": from_name,
            "to_user": to_name,
            "note": route.instruction,
            "metadata": {
                "from": from_name,
                "to": to_name,
                "operation": route.get_route_type_display(),
                "status": route.route_status,
                "status_display": route.get_route_status_display(),
            },
            "at": route.assigned_at,
        })
    for comment in letter.comments.select_related("author"):
        events.append({
            "kind": "comment", "action": "یادداشت",
            "actor": comment.author.get_full_name() if comment.author_id else "",
            "note": comment.body, "metadata": {}, "at": comment.created_at,
        })
    events.sort(key=lambda item: item["at"])
    for event in events:
        event["at"] = event["at"].isoformat()
    return success_response(data=events)


@api_view(["GET", "POST"])
def correspondence_business_links(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    if request.method == "GET":
        return success_response(data=business.links_for(letter.company, "correspondence", letter.id, request.user))
    try:
        business.add_link(
            letter.company,
            request.user,
            "correspondence",
            letter.id,
            request.data.get("entity_type"),
            request.data.get("source_record_id"),
            request.data.get("relationship_type", "about"),
            request.data.get("label", ""),
        )
    except OfficeError as exc:
        return _fail(exc)
    return success_response(
        data=business.links_for(letter.company, "correspondence", letter.id, request.user),
        message="رکورد مالی پیوند شد",
        http_status_code=201,
    )


@api_view(["DELETE"])
def correspondence_business_link_delete(request, pk, link_id):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    from .models import OfficeBusinessLink

    link = OfficeBusinessLink.objects.filter(
        pk=link_id, company=letter.company, office_object_type="correspondence",
        office_object_id=str(letter.id),
    ).first()
    if link is None:
        return not_found_response("پیوند یافت نشد")
    link.delete()
    return success_response(message="پیوند حذف شد")


@api_view(["GET"])
def office_meta(request):
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company
    users = (
        User.objects.filter(company=company, is_active=True)
        .select_related("division", "team")
        .order_by("first_name", "username")
    )
    return success_response(data={
        "secretariats": SecretariatSerializer(
            Secretariat.objects.filter(company=company, is_active=True), many=True).data,
        "users": [
            {
                "id": user.id,
                "name": user.get_full_name() or user.username,
                "username": user.username,
                "role": user.role,
                "email": user.email,
                "division": user.division_id,
                "division_name": user.division.name if user.division_id else "",
                "team_name": user.team.name if user.team_id else "",
            }
            for user in users
        ],
        "teams": [
            {"id": team.id, "name": team.name, "division": team.division.name}
            for team in Team.objects.filter(division__company=company).select_related("division")
        ],
        "divisions": [
            {"id": division.id, "name": division.name}
            for division in Division.objects.filter(company=company)
        ],
        "types": [{"value": value, "label": label} for value, label in Correspondence.TYPE_CHOICES],
        "statuses": [{"value": value, "label": label} for value, label in Correspondence.STATUS_CHOICES],
        "priorities": [{"value": value, "label": label} for value, label in Correspondence.PRIORITY_CHOICES],
        "confidentialities": [
            {"value": value, "label": label} for value, label in Correspondence.CONFIDENTIALITY_CHOICES
        ],
        "tags": OfficeTagSerializer(visible_tags(request.user), many=True).data,
        "capabilities": {
            "privileged": is_privileged(request.user),
            "view_financials": business.can_see_financials(request.user),
            "can_manage_circulars": bool(is_privileged(request.user) or getattr(request.user, "can_manage_circulars", False)),
            "can_view_operational_docs": bool(is_privileged(request.user) or getattr(request.user, "can_view_operational_docs", False) or getattr(request.user, "can_manage_operational_docs", False)),
            "can_manage_operational_docs": bool(is_privileged(request.user) or getattr(request.user, "can_manage_operational_docs", False)),
            "register_secretariat_ids": list(
                SecretariatMember.objects.filter(user=request.user, can_register=True)
                .values_list("secretariat_id", flat=True)
            ),
        },
    })


@api_view(["GET"])
def integration_health(request):
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company
    from apps.crm.models import Opportunity
    from apps.finance.models import Customer, Invoice, Receipt

    return success_response(data={
        "source": "nexivo_business",
        "mode": "read_only_in_process",
        "read_at": timezone.now().isoformat(),
        "counts": {
            "customer": Customer.objects.filter(company=company).count(),
            "invoice": Invoice.objects.filter(company=company).count(),
            "receipt": Receipt.objects.filter(company=company).count(),
            "opportunity": Opportunity.objects.filter(company=company).count(),
        },
    })


@api_view(["GET"])
def integration_search(request):
    gate = _gate(request)
    if gate:
        return gate
    entity_type = request.query_params.get("entity_type", "customer")
    try:
        results = business.search(request.user.company, entity_type, request.query_params.get("q", ""),
                                  request.user)
    except OfficeError as exc:
        return _fail(exc)
    return success_response(data=results, meta={"entity_type": entity_type})


@api_view(["GET"])
def integration_record(request, entity_type, record_id):
    gate = _gate(request)
    if gate:
        return gate
    try:
        dto = business.resolve(request.user.company, entity_type, record_id, request.user)
    except OfficeError as exc:
        return _fail(exc)
    return success_response(data=dto)


@api_view(["GET", "POST"])
def secretariat_list(request):
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company
    if request.method == "GET":
        rows = Secretariat.objects.filter(company=company).prefetch_related("members__user")
        return success_response(data=[{
            "id": row.id,
            "name": row.name,
            "code": row.code,
            "is_active": row.is_active,
            "number_pattern": row.number_pattern,
            "sequence_padding": row.sequence_padding,
            "persian_digits": row.persian_digits,
            "type_letters": row.type_letters or {},
            "members": [
                {"id": member.id, "user": member.user_id,
                 "user_name": member.user.get_full_name() or member.user.username,
                 "can_register": member.can_register}
                for member in row.members.all()
            ],
        } for row in rows])

    if not is_privileged(request.user):
        return forbidden_response("ایجاد دبیرخانه فقط برای مدیران مجاز است")
    name = (request.data.get("name") or "").strip()
    code = (request.data.get("code") or "").strip().upper()
    if not name or not code:
        return business_rule_error("نام و کد دبیرخانه الزامی است")
    secretariat, created = Secretariat.objects.get_or_create(
        company=company, code=code, defaults={"name": name, "created_by": request.user},
    )
    if not created:
        return business_rule_error("دبیرخانه‌ای با این کد وجود دارد")
    return success_response(data=SecretariatSerializer(secretariat).data, message="دبیرخانه ایجاد شد",
                            http_status_code=201)


@api_view(["PATCH"])
def secretariat_detail(request, pk):
    """Numbering rules: admins or any member (manager) of that secretariat."""
    gate = _gate(request)
    if gate:
        return gate
    secretariat = Secretariat.objects.filter(pk=pk, company=request.user.company).first()
    if secretariat is None:
        return not_found_response("دبیرخانه پیدا نشد")
    if not (is_privileged(request.user) or is_secretariat_member(request.user, secretariat.id)):
        return forbidden_response("تغییر شماره‌گذاری فقط برای مدیر دبیرخانه یا مدیران مجاز است")
    serializer = SecretariatNumberingSerializer(secretariat, data=request.data, partial=True)
    if not serializer.is_valid():
        return validation_error_response(serializer.errors)
    serializer.save()
    return success_response(
        data=SecretariatSerializer(secretariat).data,
        message="تنظیمات شماره‌گذاری ذخیره شد",
    )


@api_view(["POST", "DELETE"])
def secretariat_member(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    secretariat = Secretariat.objects.filter(pk=pk, company=request.user.company).first()
    if secretariat is None:
        return not_found_response("دبیرخانه یافت نشد")
    if not is_privileged(request.user):
        return forbidden_response("مدیریت اعضای دبیرخانه فقط برای مدیران مجاز است")

    if request.method == "POST":
        user = User.objects.filter(pk=request.data.get("user_id"), company=secretariat.company,
                                   is_active=True).first()
        if user is None:
            return business_rule_error("کاربر انتخاب‌شده در این شرکت فعال نیست")
        member, _ = SecretariatMember.objects.get_or_create(
            secretariat=secretariat, user=user,
            defaults={"can_register": bool(request.data.get("can_register", True))},
        )
        if "can_register" in request.data:
            member.can_register = bool(request.data["can_register"])
            member.save(update_fields=["can_register"])
        return success_response(data={"id": member.id, "can_register": member.can_register},
                                message="عضو دبیرخانه ثبت شد", http_status_code=201)

    member = SecretariatMember.objects.filter(
        pk=request.data.get("member_id"), secretariat=secretariat,
    ).first()
    if member is None:
        return not_found_response("عضو یافت نشد")
    member.delete()
    return success_response(message="عضو حذف شد")


@api_view(["GET", "POST"])
def correspondence_attachments(request, pk):
    """List or upload private attachments for a letter."""
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    if request.method == "GET":
        attachments = letter.attachments.select_related("uploaded_by")
        return success_response(data=AttachmentSerializer(attachments, many=True).data)
    upload = request.FILES.get("file")
    if upload is None:
        return business_rule_error("فایلی انتخاب نشده است")
    try:
        attachment = add_attachment(letter, request.user, upload)
    except OfficeError as exc:
        return _fail(exc)
    return success_response(
        data=AttachmentSerializer(attachment).data,
        message="پیوست افزوده شد",
        http_status_code=201,
    )


@api_view(["DELETE"])
def correspondence_attachment_delete(request, pk, attachment_id):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    attachment = letter.attachments.filter(pk=attachment_id).first()
    if attachment is None:
        return not_found_response("پیوست یافت نشد")
    try:
        delete_attachment(attachment, request.user)
    except OfficeError as exc:
        return _fail(exc)
    return success_response(data=None, message="پیوست حذف شد")


@api_view(["GET"])
def correspondence_attachment_download(request, pk, attachment_id):
    """Stream one private file after the same access checks as the letter."""
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    attachment = letter.attachments.filter(pk=attachment_id, company=letter.company).first()
    if attachment is None:
        return not_found_response("پیوست یافت نشد")
    try:
        handle = attachment.file.open("rb")
    except (FileNotFoundError, OSError):
        return not_found_response("فایل پیوست در دسترس نیست")
    inline = request.query_params.get("inline") == "1"
    response = FileResponse(
        handle,
        as_attachment=not inline,
        filename=attachment.original_name,
        content_type=attachment.content_type or "application/octet-stream",
    )
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    # Even a file that would render in a browser cannot run script or frame
    # itself: it is a download, not a page.
    response["Content-Security-Policy"] = "default-src 'none'; sandbox"
    response["X-Frame-Options"] = "DENY"
    # Log only the first download per attachment to keep timeline clean
    already_downloaded = letter.actions.filter(
        action="attachment_downloaded",
        metadata__attachment_id=attachment.id,
    ).exists()
    if not already_downloaded:
        actor_name = (request.user.get_full_name() or request.user.username) if request.user else "کاربر"
        log_action(
            letter,
            request.user,
            "attachment_downloaded",
            note=attachment.original_name,
            metadata={
                "attachment_id": attachment.id,
                "filename": attachment.original_name,
                "actor": actor_name,
            },
        )
    return response


@api_view(["GET", "POST"])
def contracts(request):
    """Contract registry: each contract owns an automatically issued letter."""
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company
    if request.method == "GET":
        qs = Contract.objects.filter(company=company).select_related("secretariat", "correspondence")
        term = (request.query_params.get("q") or "").strip()
        if term:
            qs = qs.filter(
                Q(title__icontains=term) | Q(counterparty__icontains=term)
                | Q(contract_number__icontains=term)
            )
        return success_response(data=ContractSerializer(qs[:200], many=True).data)

    serializer = ContractCreateSerializer(data=request.data)
    if not serializer.is_valid():
        return validation_error_response(serializer.errors)
    try:
        contract, registered = create_contract(request.user, serializer.validated_data)
    except OfficeError as exc:
        return _fail(exc)
    message = "قرارداد ثبت و نامهٔ آن صادر شد" if registered else "قرارداد ثبت شد؛ نامه به‌صورت پیش‌نویس ساخته شد"
    return success_response(
        data=ContractSerializer(contract).data, message=message, http_status_code=201,
    )


@api_view(["GET"])
def contract_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    contract = (
        Contract.objects.filter(pk=pk, company=request.user.company)
        .select_related("secretariat", "correspondence")
        .first()
    )
    if contract is None:
        return not_found_response("قرارداد یافت نشد")
    return success_response(data=ContractSerializer(contract).data)


@api_view(["DELETE"])
def correspondence_delete(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    try:
        number = delete_correspondence(letter, request.user)
    except OfficeError as exc:
        return _fail(exc)
    message = f"نامه حذف شد و شمارهٔ {number} آزاد شد" if number else "نامه حذف شد"
    return success_response(data={"registration_number": number}, message=message)


# ── Office Tags (General & Circular Categories) ──────────────────

@api_view(["GET", "POST"])
def office_tags(request):
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company
    if request.method == "GET":
        qs = visible_tags(request.user)
        cat = request.query_params.get("category")
        if cat:
            qs = qs.filter(category=cat)
        return success_response(data=OfficeTagSerializer(qs, many=True).data)

    name = (request.data.get("name") or "").strip()
    category = request.data.get("category", "general")
    color = (request.data.get("color") or "#3678F6").strip()
    if not name:
        return validation_error_response({"name": ["نام برچسب الزامی است."]})
    if category not in ("general", "circular"):
        return validation_error_response({"category": ["دسته‌بندی برچسب نامعتبر است."]})
    if category == "circular" and not (
        is_privileged(request.user)
        or getattr(request.user, "can_manage_circulars", False)
        or SecretariatMember.objects.filter(secretariat__company=company, user=request.user).exists()
    ):
        return forbidden_response("شما مجوز تعریف برچسب بخش‌نامه را ندارید.")

    tag, created = OfficeTag.objects.get_or_create(
        company=company,
        category=category,
        name=name,
        defaults={"color": color, "created_by": request.user},
    )
    if not created:
        changed = []
        if color and tag.color != color:
            tag.color = color
            changed.append("color")
        if tag.created_by_id is None:
            tag.created_by = request.user
            changed.append("created_by")
        if changed:
            tag.save(update_fields=changed)
    return success_response(
        data=OfficeTagSerializer(tag).data,
        message="برچسب ثبت شد" if created else "برچسب از قبل موجود بود",
        http_status_code=201 if created else 200,
    )


@api_view(["DELETE", "PATCH"])
def office_tag_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    tag = visible_tags(request.user).filter(pk=pk).first()
    if tag is None:
        return not_found_response("برچسب یافت نشد")
    if not (
        can_view_all_tags_and_circulars(request.user)
        or tag.created_by_id == request.user.id
        or visible_tags(request.user).filter(pk=tag.pk).exists()
    ):
        return forbidden_response("شما مجوز ویرایش یا حذف این برچسب را ندارید.")

    if request.method == "DELETE":
        tag.delete()
        return success_response(message="برچسب حذف شد")

    if "name" in request.data and str(request.data["name"]).strip():
        tag.name = str(request.data["name"]).strip()
    if "color" in request.data and str(request.data["color"]).strip():
        tag.color = str(request.data["color"]).strip()
    tag.save()
    return success_response(data=OfficeTagSerializer(tag).data, message="برچسب به‌روزرسانی شد")


@api_view(["PUT", "POST"])
def correspondence_tags(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error
    if not (
        is_privileged(request.user)
        or letter.created_by_id == request.user.id
        or letter.owner_id == request.user.id
        or is_secretariat_member(request.user, letter.secretariat_id)
    ):
        return forbidden_response("شما مجوز برچسب‌گذاری این سند را ندارید.")

    tag_ids = list(request.data.get("tag_ids") or [])
    tag_names = list(request.data.get("tag_names") or [])
    if can_view_all_tags_and_circulars(request.user):
        letter.tags.clear()
    else:
        allowed_ids = list(visible_tags(request.user).values_list("id", flat=True))
        letter.tags.remove(*letter.tags.filter(pk__in=allowed_ids))
    if tag_ids:
        letter.tags.add(*visible_tags(request.user).filter(pk__in=tag_ids))
    if tag_names:
        tag_cat = "circular" if letter.correspondence_type == "circular" else "general"
        for raw_name in tag_names:
            name = str(raw_name).strip()
            if name:
                tag_obj, _ = OfficeTag.objects.get_or_create(
                    company=letter.company,
                    category=tag_cat,
                    name=name,
                    defaults={"created_by": request.user},
                )
                letter.tags.add(tag_obj)

    visible_letter_tags = visible_tags(request.user).filter(pk__in=letter.tags.values_list("pk", flat=True))
    return success_response(
        data=OfficeTagSerializer(visible_letter_tags, many=True).data,
        message="برچسب‌های سند به‌روزرسانی شد",
    )


# ── Office Reminders ─────────────────────────────────────────────

@api_view(["GET", "POST"])
def office_reminders(request):
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company
    if request.method == "GET":
        # Every user's reminders are strictly private/personal to themselves
        qs = (
            OfficeReminder.objects.filter(company=company)
            .filter(Q(target_user=request.user) | Q(target_user__isnull=True, created_by=request.user))
            .select_related("created_by", "target_user")
        )
        status_filter = request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        return success_response(data=OfficeReminderSerializer(qs.order_by("remind_at")[:200], many=True).data)

    serializer = OfficeReminderCreateSerializer(data=request.data)
    if not serializer.is_valid():
        return validation_error_response(serializer.errors)
    d = serializer.validated_data
    # Personal reminder: always assign strictly to the creator/owner
    target_user = request.user

    reminder = OfficeReminder.objects.create(
        company=company,
        title=d["title"].strip(),
        description=d.get("description", ""),
        remind_at=d["remind_at"],
        remind_at_jalali=d.get("remind_at_jalali", ""),
        created_by=request.user,
        target_user=target_user,
        linked_entity_type=d.get("linked_entity_type", ""),
        linked_entity_id=str(d.get("linked_entity_id", "")),
        linked_label=d.get("linked_label", ""),
    )
    return success_response(
        data=OfficeReminderSerializer(reminder).data,
        message="یادآور با موفقیت ثبت شد",
        http_status_code=201,
    )


@api_view(["PATCH", "DELETE"])
def office_reminder_detail(request, pk):
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company
    reminder = OfficeReminder.objects.filter(pk=pk, company=company).first()
    if reminder is None:
        return not_found_response("یادآور یافت نشد")
    is_owner = (
        reminder.target_user_id == request.user.id
        or (reminder.target_user_id is None and reminder.created_by_id == request.user.id)
    )
    if not is_owner:
        return forbidden_response("شما مجوز دسترسی به این یادآور را ندارید.")

    if request.method == "DELETE":
        reminder.delete()
        return success_response(message="یادآور حذف شد")

    new_status = request.data.get("status")
    if new_status in ("pending", "triggered", "done"):
        reminder.status = new_status
    if "title" in request.data and str(request.data["title"]).strip():
        reminder.title = str(request.data["title"]).strip()
    if "description" in request.data:
        reminder.description = str(request.data["description"])
    reminder.save()
    return success_response(data=OfficeReminderSerializer(reminder).data, message="یادآور به‌روزرسانی شد")


@api_view(["GET"])
def reminder_link_candidates(request):
    """Search correspondence, invoices, payments, or Orbit messages to attach to a reminder."""
    gate = _gate(request)
    if gate:
        return gate
    entity_type = (request.query_params.get("type") or "").strip()
    q = (request.query_params.get("q") or "").strip()
    results = []

    if entity_type == "correspondence":
        qs = _base_queryset(request.user)
        if q:
            qs = qs.filter(Q(subject__icontains=q) | Q(registration_number__icontains=q))
        for item in qs.order_by("-created_at")[:25]:
            num = item.registration_number or "پیش‌نویس"
            results.append({"id": str(item.id), "label": f"[{num}] {item.subject}"})
    elif entity_type == "invoice":
        if business.can_see_financials(request.user):
            from apps.billing.models import Invoice
            qs = Invoice.objects.filter(reversed_at__isnull=True)
            if q:
                qs = qs.filter(Q(letter_number__icontains=q) | Q(payer__icontains=q))
            for inv in qs.order_by("-issue_date", "-id")[:25]:
                results.append({"id": str(inv.id), "label": f"صورت‌حساب {inv.letter_number} — {inv.payer}"})
    elif entity_type == "payment":
        if business.can_see_financials(request.user):
            from apps.billing.models import Payment
            qs = Payment.objects.all()
            if q:
                qs = qs.filter(Q(tracking_number__icontains=q) | Q(payer__icontains=q))
            for p in qs.order_by("-payment_date", "-id")[:25]:
                results.append({"id": str(p.id), "label": f"پرداخت {p.tracking_number or p.id} — {p.payer}"})
    elif entity_type == "orbit_message":
        try:
            from apps.messaging.models import Message
            qs = Message.objects.filter(
                conversation__company=request.user.company,
                conversation__participants=request.user,
                deleted_at__isnull=True,
            ).select_related("sender", "conversation")
            if q:
                qs = qs.filter(Q(content__icontains=q) | Q(conversation__title__icontains=q))
            for msg in qs.order_by("-created_at")[:25]:
                snippet = (msg.content or "")[:60].replace("\n", " ")
                sender = msg.sender.get_full_name() or msg.sender.username if msg.sender_id else ""
                results.append({"id": str(msg.conversation_id), "label": f"پیام {sender}: {snippet}"})
        except Exception:
            pass

    return success_response(data=results)


# ── Letter Templates & Official Print Data ─────────────────────────────

DEFAULT_TEMPLATES_SEED = [
    {
        "title": "معرفی‌نامه مسافر به هتل و تأییدیه اقامت",
        "template_type": "outgoing",
        "subject_template": "معرفی مسافر و تأییدیه رزرو اقامت",
        "body_template": (
            "مدیریت محترم هتل ...\n\n"
            "با سلام و احترام،\n"
            "بدین‌وسیله مسافر(ین) محترم به شرح ذیل جهت اقامت و بهره‌مندی از خدمات در آن هتل گرامی معرفی می‌گردند:\n\n"
            "• نام و نام خانوادگی مسافر: {{نام_مسافر}}\n"
            "• تاریخ ورود (Check-in): {{تاریخ_ورود}}\n"
            "• تاریخ خروج (Check-out): {{تاریخ_خروج}}\n"
            "• تعداد شب اقامت: {{تعداد_شب}}\n"
            "• نوع اتاق و خدمات: {{نوع_اتاق}}\n"
            "• شماره واچر / رفرنس رزرواسیون: {{شماره_واچر}}\n\n"
            "خواهشمند است دستور فرمایید همکاری‌های لازم جهت پذیرش و تکریم مسافرین گرامی معمول و خدمات به بهترین نحو ارائه گردد. شایان ذکر است کلیه هزینه‌های اقامت بر اساس قرارداد فی‌مابین توسط این شرکت پرداخت و تسویه خواهد شد.\n\n"
            "پیشاپیش از حسن همکاری و مساعدت جنابعالی و همکاران محترم کمال تشکر را داریم."
        ),
        "is_default": True,
    },
    {
        "title": "اعلام صورت‌حساب و درخواست تسویه مالی",
        "template_type": "outgoing",
        "subject_template": "ارسال صورت‌حساب و درخواست واریز بدهی",
        "body_template": (
            "مدیریت محترم امور مالی شرکت ...\n\n"
            "با سلام و احترام،\n"
            "بدین‌وسیله به پیوست صورت‌حساب شماره {{شماره_صورتحساب}} مربوط به خدمات مسافرتی و پروازی ارائه شده در بازه زمانی {{بازه_زمانی}} به مبلغ {{مبلغ}} ریال جهت استحضار و صدور دستور پرداخت ایفاد می‌گردد.\n\n"
            "خواهشمند است دستور فرمایید پس از بررسی اسناد مالی، نسبت به واریز مبلغ مذکور به شماره حساب بانکی این شرکت نزد بانک ... اقدام نموده و تصویر حواله بانکی را جهت ثبت در سوابق حسابداری ارسال فرمایید.\n\n"
            "پیشاپیش از بذل توجه و همکاری همیشگی آن مجموعه سپاسگزاریم."
        ),
        "is_default": True,
    },
    {
        "title": "استعلام نرخ و ظرفیت پرواز / تور گروهی",
        "template_type": "outgoing",
        "subject_template": "استعلام نرخ و درخواست مسدودی ظرفیت پروازی",
        "body_template": (
            "مدیریت محترم رزرواسیون و بازرگانی هواپیمایی ...\n\n"
            "با سلام و احترام،\n"
            "احتراماً پیرو مذاکرات قبلی، این شرکت متقاضی استعلام نرخ رقابتی و رزرو سهمیه جهت یک گروه مسافرتی با شرایط زیر می‌باشد:\n\n"
            "• مسیر پروازی: {{مسیر_پرواز}}\n"
            "• تاریخ پرواز رفت: {{تاریخ_رفت}}\n"
            "• تاریخ پرواز برگشت: {{تاریخ_برگشت}}\n"
            "• تعداد مسافرین: {{تعداد_نفرات}} نفر\n"
            "• کلاس پروازی درخواستی: {{کلاس_پروازی}}\n\n"
            "خواهشمند است دستور فرمایید مناسب‌ترین نرخ گروهی، مهلت زمانی صدور بلیت (Time Limit) و شرایط کنسلی به این شرکت اعلام گردد."
        ),
        "is_default": True,
    },
    {
        "title": "گواهی رسمی حسن انجام خدمات مسافرتی",
        "template_type": "outgoing",
        "subject_template": "گواهی و تأییدیه حسن انجام خدمات مسافرتی و گردشگری",
        "body_template": (
            "به: سازمان‌ها، نهادها و مراجع ذی‌ربط\n\n"
            "با سلام و احترام،\n"
            "بدین‌وسیله گواهی می‌شود شرکت خدمات مسافرت هوایی، جهانگردی و زیارتی کرمان خودرو بر اساس تعهدات قراردادی، کلیه خدمات مسافرتی شامل رزرو بلیت هواپیما، ترانسفر فرودگاهی و هماهنگی اقامت هتل مسافرین محترم را در کمال دقت، انضباط و رعایت استانداردهای عالی گردشگری به انجام رسانیده است.\n\n"
            "این گواهی بر اساس درخواست نامبرده صادر گردیده و فاقد هرگونه ارزش قانونی دیگر می‌باشد."
        ),
        "is_default": True,
    },
    {
        "title": "نامه اداری عمومی صادره به سازمان‌ها",
        "template_type": "outgoing",
        "subject_template": "موضوع نامه اداری",
        "body_template": (
            "مدیریت محترم ...\n\n"
            "با سلام و احترام،\n"
            "احتراماً به استحضار می‌رساند ...\n\n"
            "خواهشمند است دستور فرمایید در خصوص موضوع مطروحه بررسی لازم معمول و نتیجه را جهت اقدامات بعدی به این شرکت اعلام فرمایند.\n\n"
            "با تشکر و تجدید احترام"
        ),
        "is_default": True,
    },
    {
        "title": "درخواست تغییر تاریخ یا استرداد بلیت",
        "template_type": "outgoing",
        "subject_template": "درخواست استرداد / تغییر تاریخ پرواز",
        "body_template": (
            "واحد محترم فروش و استرداد بلیت هواپیمایی ...\n\n"
            "با سلام و احترام،\n"
            "احتراماً با عنایت به تغییر برنامه سفر مسافر گرامی به نام {{نام_مسافر}} دارنده بلیت الکترونیکی شماره {{شماره_بلیت}} در مسیر {{مسیر}} مورخ {{تاریخ_پرواز}}، خواهشمند است دستور فرمایید نسبت به {{درخواست_استرداد_یا_تغییر}} بر اساس ضوابط و مقررات جاری اقدام مقتضی معمول فرمایید.\n\n"
            "با تشکر از همکاری شایسته شما"
        ),
        "is_default": True,
    },
]


@api_view(["GET", "POST"])
def letter_templates(request):
    """List or create letter templates; auto-seeds default templates if empty."""
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company

    if request.method == "POST":
        title = (request.data.get("title") or "").strip()
        if not title:
            return validation_error_response("عنوان قالب الزامی است.")
        template = LetterTemplate.objects.create(
            company=company,
            title=title,
            template_type=request.data.get("template_type") or "outgoing",
            subject_template=request.data.get("subject_template") or "",
            body_template=request.data.get("body_template") or "",
            is_default=False,
        )
        return success_response(
            data=LetterTemplateSerializer(template).data, message="قالب نامه ایجاد شد"
        )

    # Seed default templates for company if none exist
    if not LetterTemplate.objects.filter(company=company).exists():
        for item in DEFAULT_TEMPLATES_SEED:
            LetterTemplate.objects.create(company=company, **item)

    qs = LetterTemplate.objects.filter(company=company)
    ttype = request.query_params.get("type")
    if ttype:
        qs = qs.filter(Q(template_type=ttype) | Q(template_type="outgoing"))

    data = LetterTemplateSerializer(qs, many=True).data
    return success_response(data=data)


@api_view(["GET", "PUT", "DELETE"])
def letter_template_detail(request, pk):
    """Retrieve, update or delete a letter template."""
    gate = _gate(request)
    if gate:
        return gate
    company = request.user.company
    template = LetterTemplate.objects.filter(pk=pk, company=company).first()
    if template is None:
        return not_found_response("قالب نامه یافت نشد")

    if request.method == "DELETE":
        template.delete()
        return success_response(message="قالب نامه حذف شد")

    if request.method == "PUT":
        serializer = LetterTemplateSerializer(template, data=request.data, partial=True)
        if not serializer.is_valid():
            return validation_error_response("داده‌های ارسالی نامعتبر است", details=serializer.errors)
        serializer.save()
        return success_response(data=serializer.data, message="قالب نامه به‌روزرسانی شد")

    return success_response(data=LetterTemplateSerializer(template).data)


@api_view(["GET"])
def correspondence_print_data(request, pk):
    """Retrieve full official print context for a letter on official letterhead."""
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error

    from apps.billing.models import CompanySettings
    from apps.billing.services.generation import _data_uri
    from apps.billing.services.normalize import gregorian_to_persian, to_persian_digits

    company_settings = CompanySettings.load()

    # Formatted Persian registration number
    reg_num = letter.registration_number or "پیش‌نویس"
    reg_num_persian = to_persian_digits(reg_num)

    # Date
    letter_date_j = letter.letter_date_jalali or (
        gregorian_to_persian(letter.letter_date)
        if letter.letter_date
        else gregorian_to_persian(letter.created_at.date())
    )
    letter_date_persian = to_persian_digits(letter_date_j)

    recipients_list = []
    for r in letter.recipients.select_related("recipient_user", "recipient_team", "recipient_division").all():
        name = ""
        if r.recipient_user:
            name = r.recipient_user.get_full_name() or r.recipient_user.username
        elif r.recipient_team:
            name = f"تیم {r.recipient_team.name}"
        elif r.recipient_division:
            name = f"بخش {r.recipient_division.name}"
        else:
            name = r.external_name or ""
        recipients_list.append({
            "id": r.id,
            "name": name,
            "delivery_type": r.delivery_type,
            "delivery_type_display": r.get_delivery_type_display(),
        })

    primary_recipient = next((r["name"] for r in recipients_list if r["delivery_type"] == "primary"), "")
    if not primary_recipient and recipients_list:
        primary_recipient = recipients_list[0]["name"]

    cc_recipients = [
        r["name"] for r in recipients_list if r["delivery_type"] in ("cc", "action_required", "information")
    ]

    attachments_count = letter.attachments.count()

    from .letter_pdf import normalize_letter_design, resolve_org_signatories

    cfg = normalize_letter_design(company_settings.letterhead_config)
    ceo_name, org_signatories = resolve_org_signatories(letter, company_settings)

    data = {
        "letter": {
            "id": letter.id,
            "subject": letter.subject,
            "body": letter.body,
            "registration_number": reg_num,
            "registration_number_persian": reg_num_persian,
            "letter_date_jalali": letter_date_j,
            "letter_date_persian": letter_date_persian,
            "correspondence_type": letter.correspondence_type,
            "correspondence_type_display": letter.get_correspondence_type_display(),
            "confidentiality": letter.confidentiality,
            "confidentiality_display": letter.get_confidentiality_display(),
            "priority": letter.priority,
            "priority_display": letter.get_priority_display(),
            "sender_name": letter.sender_name or (
                letter.sender_user.get_full_name() or letter.sender_user.username if letter.sender_user else ""
            ),
            "sender_organization": letter.sender_organization or "",
            "primary_recipient": primary_recipient,
            "cc_recipients": cc_recipients,
            "attachments_count": attachments_count,
            "attachments_count_persian": to_persian_digits(attachments_count),
        },
        "company": {
            "name": company_settings.company_name or "شرکت خدمات مسافرت هوایی، جهانگردی و زیارتی کرمان خودرو",
            "national_id": to_persian_digits(company_settings.national_id),
            "economic_code": to_persian_digits(company_settings.economic_code),
            "registration_number": to_persian_digits(company_settings.registration_number),
            "address": company_settings.address,
            "postal_code": to_persian_digits(company_settings.postal_code),
            "phone": to_persian_digits(company_settings.phone),
            "manager_name": ceo_name,
            "manager_position": company_settings.manager_position or "مدیرعامل",
            "logo_data_uri": _data_uri(company_settings.logo_path),
            "signature_data_uri": _data_uri(company_settings.signature_path),
            "stamp_data_uri": _data_uri(company_settings.stamp_path),
            "letterhead_data_uri": _data_uri(company_settings.letterhead_path),
            "letterhead_config": cfg,
        },
        "signatories": org_signatories,
    }
    return success_response(data=data)


class _AutoDeleteTempFile:
    """File-like wrapper that removes the temporary server PDF immediately after streaming closes."""

    def __init__(self, path: str):
        self.path = path
        self._fp = open(path, "rb")

    def read(self, size: int = -1):
        return self._fp.read(size)

    def close(self):
        try:
            self._fp.close()
        finally:
            try:
                import os
                if os.path.exists(self.path):
                    os.unlink(self.path)
            except OSError:
                pass

    def __getattr__(self, name):
        return getattr(self._fp, name)


@api_view(["POST", "GET"])
def correspondence_export_pdf(request, pk):
    """Render official letter on letterhead as a temporary PDF file, stream it, then delete it from disk."""
    gate = _gate(request)
    if gate:
        return gate
    letter, error = _letter(request, pk)
    if error:
        return error

    import os
    import tempfile
    from apps.billing.services.generation import GenerationError
    from .letter_pdf import render_letter_pdf_bytes

    payload = request.data if request.method == "POST" and isinstance(request.data, dict) else {}
    mode = str(payload.get("mode") or request.query_params.get("mode") or "download").lower()

    try:
        pdf_bytes = render_letter_pdf_bytes(letter, overrides=payload)
    except GenerationError as exc:
        return business_rule_error(str(exc))

    tmp_fd, tmp_path = tempfile.mkstemp(prefix=f"letter_{letter.id}_", suffix=".pdf")
    try:
        with os.fdopen(tmp_fd, "wb") as f:
            f.write(pdf_bytes)
        handle = _AutoDeleteTempFile(tmp_path)
    except Exception:
        try:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
        except OSError:
            pass
        raise

    slug = (letter.registration_number or f"draft_{letter.id}").replace("/", "-")
    response = FileResponse(
        handle,
        as_attachment=(mode != "temp_print"),
        filename=f"letter_{slug}.pdf",
        content_type="application/pdf",
    )
    response["Cache-Control"] = "private, no-store"
    response["X-Temp-Pdf-Path-Cleaned"] = "true"
    return response


def _can_edit_letterhead_design(user):
    if is_privileged(user):
        return True
    if getattr(user, "can_manage_settings", False):
        return True
    return SecretariatMember.objects.filter(secretariat__company=user.company, user=user).exists()


@api_view(["GET", "PUT"])
def office_letterhead_design(request):
    """Get or update the drag-and-drop letterhead design (CompanySettings.letterhead_config)."""
    gate = _gate(request)
    if gate:
        return gate
    from apps.billing.models import CompanySettings
    from .letter_pdf import normalize_letter_design

    company_settings = CompanySettings.load()
    if request.method == "GET":
        return success_response(data=normalize_letter_design(company_settings.letterhead_config))

    if not _can_edit_letterhead_design(request.user):
        return forbidden_response("شما مجوز ویرایش قالب سربرگ را ندارید.")

    payload = request.data if isinstance(request.data, dict) else {}
    normalized = normalize_letter_design({**(company_settings.letterhead_config or {}), **payload})
    company_settings.letterhead_config = normalized
    company_settings.save(update_fields=["letterhead_config"])
    return success_response(data=normalized, message="چیدمان سربرگ با موفقیت ذخیره شد")


@api_view(["POST"])
def office_letterhead_design_reset(request):
    """Reset the drag-and-drop letterhead design back to defaults."""
    gate = _gate(request)
    if gate:
        return gate
    if not _can_edit_letterhead_design(request.user):
        return forbidden_response("شما مجوز بازنشانی قالب سربرگ را ندارید.")

    from apps.billing.models import CompanySettings
    from .letter_pdf import normalize_letter_design

    company_settings = CompanySettings.load()
    normalized = normalize_letter_design({})
    company_settings.letterhead_config = normalized
    company_settings.save(update_fields=["letterhead_config"])
    return success_response(data=normalized, message="چیدمان سربرگ به حالت پیش‌فرض بازگشت")

