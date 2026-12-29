from django.contrib import admin

from .models import TrainingGuide


@admin.register(TrainingGuide)
class TrainingGuideAdmin(admin.ModelAdmin):
    list_display = ("scenario_id", "title", "module", "order", "updated_at")
    list_filter = ("module",)
    search_fields = ("scenario_id", "title")
