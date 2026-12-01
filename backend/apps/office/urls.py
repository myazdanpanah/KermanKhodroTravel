"""Nexivo Office URL patterns."""

from django.urls import path

from . import views

urlpatterns = [
    path("workbench/", views.workbench, name="office-workbench"),
    path("workbench/list/", views.workbench_list, name="office-workbench-list"),

    path("correspondence/", views.correspondence_list, name="office-correspondence-list"),
    path("correspondence/<int:pk>/", views.correspondence_detail, name="office-correspondence-detail"),
    path("correspondence/<int:pk>/delete/", views.correspondence_delete, name="office-correspondence-delete"),
    path("correspondence/<int:pk>/register/", views.correspondence_register, name="office-correspondence-register"),
    path("correspondence/<int:pk>/refer/", views.correspondence_refer, name="office-correspondence-refer"),
    path("correspondence/<int:pk>/reply/", views.correspondence_reply, name="office-correspondence-reply"),
    path("correspondence/<int:pk>/archive/", views.correspondence_archive, name="office-correspondence-archive"),
    path("correspondence/<int:pk>/comments/", views.correspondence_comments, name="office-correspondence-comments"),
    path("correspondence/<int:pk>/timeline/", views.correspondence_timeline, name="office-correspondence-timeline"),
    path("correspondence/<int:pk>/attachments/", views.correspondence_attachments, name="office-correspondence-attachments"),
    path("correspondence/<int:pk>/attachments/<int:attachment_id>/", views.correspondence_attachment_delete, name="office-correspondence-attachment-delete"),
    path("correspondence/<int:pk>/attachments/<int:attachment_id>/download/", views.correspondence_attachment_download, name="office-correspondence-attachment-download"),
    path("correspondence/<int:pk>/business-links/", views.correspondence_business_links),
    path("correspondence/<int:pk>/business-links/<int:link_id>/", views.correspondence_business_link_delete),
    path("correspondence/<int:pk>/tags/", views.correspondence_tags, name="office-correspondence-tags"),
    path("correspondence/<int:pk>/print-data/", views.correspondence_print_data, name="office-correspondence-print-data"),
    path("correspondence/<int:pk>/pdf/", views.correspondence_export_pdf, name="office-correspondence-pdf"),
    path("letterhead-design/", views.office_letterhead_design, name="office-letterhead-design"),
    path("letterhead-design/reset/", views.office_letterhead_design_reset, name="office-letterhead-design-reset"),

    path("templates/", views.letter_templates, name="office-letter-templates"),
    path("templates/<int:pk>/", views.letter_template_detail, name="office-letter-template-detail"),

    path("tags/", views.office_tags, name="office-tags"),
    path("tags/<int:pk>/", views.office_tag_detail, name="office-tag-detail"),

    path("reminders/", views.office_reminders, name="office-reminders"),
    path("reminders/candidates/", views.reminder_link_candidates, name="office-reminder-candidates"),
    path("reminders/<int:pk>/", views.office_reminder_detail, name="office-reminder-detail"),

    path("contracts/", views.contracts, name="office-contracts"),
    path("contracts/<int:pk>/", views.contract_detail, name="office-contract-detail"),

    path("meta/", views.office_meta, name="office-meta"),
    path("secretariats/", views.secretariat_list, name="office-secretariat-list"),
    path("secretariats/<int:pk>/", views.secretariat_detail, name="office-secretariat-detail"),
    path("secretariats/<int:pk>/members/", views.secretariat_member, name="office-secretariat-members"),
    path("integrations/business/health/", views.integration_health),
    path("integrations/business/search/", views.integration_search),
    path("integrations/business/records/<str:entity_type>/<str:record_id>/", views.integration_record),
]
