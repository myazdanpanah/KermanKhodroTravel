"""Training Center API: role-filtered guides and the page help lookup."""

from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .access import accessible_modules, can_use_training_center, guide_visible_to, is_system_admin
from .models import TrainingGuide
from .pages import guides_for_page
from .serializers import guide_detail, guide_summary

FORBIDDEN = {"detail": "مرکز آموزش برای حساب شما فعال نیست."}
NOT_ALLOWED = {"detail": "شما به این آموزش دسترسی ندارید."}


def _visible_guides(user) -> list[TrainingGuide]:
    modules = accessible_modules(user)
    admin = is_system_admin(user)
    return [
        guide
        for guide in TrainingGuide.objects.all()
        if guide_visible_to(user, guide, modules=modules, admin=admin)
    ]


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def training_guides(request):
    if not can_use_training_center(request.user):
        return Response(FORBIDDEN, status=status.HTTP_403_FORBIDDEN)
    return Response([guide_summary(guide) for guide in _visible_guides(request.user)])


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def training_guide_detail(request, scenario_id: str):
    if not can_use_training_center(request.user):
        return Response(FORBIDDEN, status=status.HTTP_403_FORBIDDEN)
    guide = get_object_or_404(TrainingGuide, scenario_id=scenario_id)
    if not guide_visible_to(request.user, guide):
        return Response(NOT_ALLOWED, status=status.HTTP_403_FORBIDDEN)
    return Response(guide_detail(guide))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def training_page_guide(request):
    """Guides that explain the page the user is on, filtered for their role."""
    if not can_use_training_center(request.user):
        return Response({"guides": []})
    path = request.query_params.get("path") or "/"
    tab = request.query_params.get("tab") or ""
    ids = guides_for_page(path, tab)
    if not ids:
        return Response({"guides": []})
    modules = accessible_modules(request.user)
    admin = is_system_admin(request.user)
    guides = {guide.scenario_id: guide for guide in TrainingGuide.objects.filter(scenario_id__in=ids)}
    visible = [
        guide_summary(guides[sid])
        for sid in ids
        if sid in guides and guide_visible_to(request.user, guides[sid], modules=modules, admin=admin)
    ]
    return Response({"guides": visible})
