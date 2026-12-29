"""Import the AutoGuide Training Center catalog into the database.

Usage:
    python manage.py sync_training_guides
    python manage.py sync_training_guides --source C:/KermanKhodroTravel/autoguide/output/training

The catalog (``training_catalog.json``) and its ``media/`` folder are built by
the AutoGuide command ``training-catalog --run <id>``. Media is copied into
``MEDIA_ROOT/training/`` so it is served through the signed media endpoint.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.training.models import TrainingGuide

DEFAULT_SOURCE = Path(settings.BASE_DIR).parent / "autoguide" / "output" / "training"


class Command(BaseCommand):
    help = "Sync Training Center guides and media from the AutoGuide catalog."

    def add_arguments(self, parser):
        parser.add_argument(
            "--source",
            default=str(DEFAULT_SOURCE),
            help="Folder that holds training_catalog.json and media/ (default: autoguide/output/training).",
        )
        parser.add_argument(
            "--no-media",
            action="store_true",
            help="Only import the JSON catalog; do not copy media files.",
        )

    def handle(self, *args, **options):
        source = Path(options["source"]).resolve()
        catalog_path = source / "training_catalog.json"
        if not catalog_path.is_file():
            raise CommandError(f"Catalog not found: {catalog_path}")

        data = json.loads(catalog_path.read_text(encoding="utf-8"))
        guides = data.get("guides") or []
        if not isinstance(guides, list):
            raise CommandError("Catalog has no guides list.")

        media_src = source / "media"
        media_dst = Path(settings.MEDIA_ROOT) / "training"
        copied = skipped = 0
        if not options["no_media"] and media_src.is_dir():
            for item in media_src.rglob("*"):
                if not item.is_file():
                    continue
                target = media_dst / item.relative_to(media_src)
                if target.is_file() and target.stat().st_size == item.stat().st_size:
                    skipped += 1
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(item, target)
                copied += 1

        seen: list[str] = []
        for order, guide in enumerate(guides):
            scenario_id = str(guide.get("scenario_id") or "").strip()
            if not scenario_id:
                continue
            TrainingGuide.objects.update_or_create(
                scenario_id=scenario_id,
                defaults={
                    "title": str(guide.get("title") or scenario_id),
                    "module": str(guide.get("module") or ""),
                    "roles": list(guide.get("roles") or []),
                    "order": order,
                    "payload": guide,
                },
            )
            seen.append(scenario_id)

        removed, _ = TrainingGuide.objects.exclude(scenario_id__in=seen).delete()

        self.stdout.write(
            self.style.SUCCESS(
                f"Synced {len(seen)} guides from {catalog_path}. "
                f"Media copied: {copied}, already up to date: {skipped}, removed stale: {removed}."
            )
        )
