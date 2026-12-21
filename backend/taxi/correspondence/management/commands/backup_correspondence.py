"""Export correspondence records for a secure local backup.

The dump contains document metadata and letter content. Store it only on
authorized administrative media. This command does not publish files.
"""

from __future__ import annotations

import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.core.serializers.json import DjangoJSONEncoder
from django.utils import timezone

from correspondence.models import CorrespondenceDocument, CorrespondenceTemplate, CorrespondenceVersion


class Command(BaseCommand):
    help = "Write a local JSON backup of administrative correspondence."

    def add_arguments(self, parser):
        parser.add_argument(
            "--output",
            default="",
            help="Destination file. Defaults to backups/correspondence-<timestamp>.json",
        )

    def handle(self, *args, **options):
        stamp = timezone.now().strftime("%Y%m%d-%H%M%S")
        output = Path(options["output"] or f"backups/correspondence-{stamp}.json")
        output.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "generated_at": timezone.now().isoformat(),
            "documents": list(CorrespondenceDocument.objects.values()),
            "versions": list(CorrespondenceVersion.objects.values()),
            "templates": list(CorrespondenceTemplate.objects.values()),
        }
        output.write_text(json.dumps(payload, cls=DjangoJSONEncoder, indent=2), encoding="utf-8")
        self.stdout.write(self.style.SUCCESS(f"Wrote {output}"))
