from __future__ import annotations

from django.db import IntegrityError, transaction
from django.utils import timezone

from correspondence.catalog import CATEGORY_PREFIX
from correspondence.models import CorrespondenceDocument, ReferenceCounter


def format_reference(prefix: str, year: int, sequence: int) -> str:
    return f"YALA-{prefix}-{year}-{sequence:06d}"


def allocate_reference(category: str, *, year: int | None = None) -> str:
    prefix = CATEGORY_PREFIX.get(category, "ADM")
    year = year or timezone.now().year
    for _ in range(12):
        try:
            with transaction.atomic():
                counter, _created = ReferenceCounter.objects.select_for_update().get_or_create(
                    prefix=prefix,
                    year=year,
                    defaults={"current_value": 0},
                )
                counter.current_value += 1
                counter.save(update_fields=["current_value", "updated_at"])
                reference = format_reference(prefix, year, counter.current_value)
                if CorrespondenceDocument.objects.filter(reference=reference).exists():
                    continue
                return reference
        except IntegrityError:
            continue
    raise RuntimeError("Unable to allocate a unique document reference.")
