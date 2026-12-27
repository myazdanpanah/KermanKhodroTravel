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
    path("correspondence/<int:pk>/routes/<int:route_id>/respond/", views.correspondence_route_respond, name="office-correspondence-route-respond"),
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
    path("correspondence/<int:pk>/docx/", views.correspondence_export_docx, name="office-correspondence-docx"),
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
    path("signatures/", views.office_user_signatures, name="office-user-signatures"),
    path("users/<int:user_id>/signature/", views.office_user_signature_detail, name="office-user-signature-detail"),
    path("integrations/business/health/", views.integration_health),
    path("integrations/business/search/", views.integration_search),
    path("integrations/business/records/<str:entity_type>/<str:record_id>/", views.integration_record),
]

# مرخصی و ماموریت
from . import staff_requests as staff_request_views  # noqa: E402

# تختهٔ وظایف (برد کانبان)
from . import boards as board_views  # noqa: E402

urlpatterns += [
    path("boards/", board_views.boards, name="office-boards"),
    path("boards/meta/", board_views.board_meta, name="office-boards-meta"),
    path("boards/my-tasks/", board_views.my_tasks, name="office-boards-my-tasks"),
    path("boards/report/", board_views.board_report, name="office-boards-report"),
    path("boards/<int:pk>/", board_views.board_detail, name="office-board-detail"),
    path("boards/<int:pk>/members/", board_views.board_members, name="office-board-members"),
    path("boards/<int:pk>/columns/", board_views.board_columns, name="office-board-columns"),
    path("boards/<int:pk>/columns/reorder/", board_views.board_columns_reorder),
    path("boards/<int:pk>/columns/<int:column_id>/", board_views.board_column_detail),
    path("boards/<int:pk>/cards/", board_views.board_cards, name="office-board-cards"),
    path("cards/<int:pk>/", board_views.card_detail, name="office-board-card-detail"),
    path("cards/<int:pk>/move/", board_views.card_move, name="office-board-card-move"),
    path("cards/<int:pk>/comments/", board_views.card_comments),
    path("cards/<int:pk>/time/start/", board_views.card_timer_start),
    path("cards/<int:pk>/time/stop/", board_views.card_timer_stop),
    path("cards/<int:pk>/time/", board_views.card_time_entry),
    path("time/<int:pk>/", board_views.time_entry_detail),
]

urlpatterns += [
    path("staff-requests/", staff_request_views.staff_requests, name="office-staff-requests"),
    path("staff-requests/meta/", staff_request_views.staff_request_meta, name="office-staff-requests-meta"),
    path("staff-requests/<int:pk>/", staff_request_views.staff_request_detail, name="office-staff-request-detail"),
    path("staff-requests/<int:pk>/approve/", staff_request_views.staff_request_approve, name="office-staff-request-approve"),
    path("staff-requests/<int:pk>/reject/", staff_request_views.staff_request_reject, name="office-staff-request-reject"),
        path("staff-requests/<int:pk>/cancel/", staff_request_views.staff_request_cancel, name="office-staff-request-cancel"),
]

# تقویم و جلسات
from . import calendar as calendar_views  # noqa: E402

urlpatterns += [
    path("calendar/meta/", calendar_views.calendar_meta, name="office-calendar-meta"),
    path("calendar/events/", calendar_views.calendar_events, name="office-calendar-events"),
    path("calendar/events/<int:pk>/", calendar_views.calendar_event_detail, name="office-calendar-event-detail"),
    path("calendar/events/<int:pk>/respond/", calendar_views.calendar_event_respond, name="office-calendar-event-respond"),
    path("calendar/events/<int:pk>/cancel-occurrence/", calendar_views.calendar_event_cancel_occurrence, name="office-calendar-event-cancel-occurrence"),
    path("calendar/events/<int:event_id>/minutes/", calendar_views.meeting_minutes, name="office-meeting-minutes"),
    path("calendar/events/<int:event_id>/decisions/", calendar_views.meeting_decisions, name="office-meeting-decisions"),
    path("calendar/decisions/<int:pk>/", calendar_views.meeting_decision_detail, name="office-meeting-decision-detail"),
    path("calendar/decisions/<int:pk>/to-task/", calendar_views.meeting_decision_to_task, name="office-meeting-decision-to-task"),
]

