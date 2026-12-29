from django.db import models


class TrainingGuide(models.Model):
    """One published user guide shown in the in-app Training Center.

    The structured content lives in ``payload`` (steps, media paths, errors…)
    and is synced from the AutoGuide catalog by ``sync_training_guides``.
    Access is never stored here: it is computed per user in ``access.py``.
    """

    scenario_id = models.CharField(max_length=120, unique=True)
    title = models.CharField(max_length=255)
    module = models.CharField(max_length=64, db_index=True)
    roles = models.JSONField(default=list)
    order = models.PositiveIntegerField(default=0)
    payload = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self) -> str:
        return f"{self.scenario_id} — {self.title}"
