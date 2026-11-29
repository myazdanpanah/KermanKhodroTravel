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
from .models import Contract, Correspondence, OfficeReminder, OfficeTag, Secretariat, SecretariatMember
from .serializers import (
    AttachmentSerializer,
    CommentSerializer,
    ContractCreateSerializer,
    ContractSerializer,
    CorrespondenceCreateSerializer,
    CorrespondenceDetailSerializer,
    CorrespondenceListSerializer,
    DraftUpdateSerializer,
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
    for action in letter.actions.select_related("actor"):
        # A referral is already represented by its route; do not show it twice.
        if action.action == "referred":
            continue
        events.append({
            "kind": "action", "action": action.action,
            "actor": action.actor.get_full_name() if action.actor_id else "",
            "note": action.note, "metadata": action.metadata, "at": action.created_at,
        })
    for route in letter.routes.select_related("from_user", "to_user"):
        events.append({
            "kind": "route", "action": f"ارجاع ({route.get_route_type_display()})",
            "actor": route.from_user.get_full_name() if route.from_user_id else "",
            "note": route.instruction,
            "metadata": {"to": route.to_user.get_full_name() if route.to_user_id else "",
                         "status": route.route_status},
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
    log_action(
        letter, request.user, "attachment_downloaded",
        metadata={"attachment_id": attachment.id},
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
        qs = OfficeReminder.objects.filter(company=company).select_related("created_by", "target_user")
        if not is_privileged(request.user):
            qs = qs.filter(Q(created_by=request.user) | Q(target_user=request.user))
        status_filter = request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        return success_response(data=OfficeReminderSerializer(qs.order_by("remind_at")[:200], many=True).data)

    serializer = OfficeReminderCreateSerializer(data=request.data)
    if not serializer.is_valid():
        return validation_error_response(serializer.errors)
    d = serializer.validated_data
    target_user = request.user
    if d.get("target_user_id"):
        candidate = User.objects.filter(pk=d["target_user_id"], company=company, is_active=True).first()
        if candidate is None:
            return validation_error_response({"target_user_id": ["کاربر انتخاب‌شده معتبر نیست."]})
        target_user = candidate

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
    if not (
        is_privileged(request.user)
        or reminder.created_by_id == request.user.id
        or reminder.target_user_id == request.user.id
    ):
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
