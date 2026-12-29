from django.urls import path

from . import views

urlpatterns = [
    path("guides/", views.training_guides, name="training-guides"),
    path("guides/<str:scenario_id>/", views.training_guide_detail, name="training-guide-detail"),
    path("page-guide/", views.training_page_guide, name="training-page-guide"),
]
