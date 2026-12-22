"""Keep manually entered correspondence recipients separate from platform records."""

from __future__ import annotations


def _record_name(kind: str, record_id: str) -> str:
    try:
        pk = int(record_id)
    except (TypeError, ValueError):
        return ""

    if kind == "employee":
        try:
            from employees.models import StaffEmployee

            row = StaffEmployee.objects.filter(pk=pk).first()
            return (row.full_name or str(row)).strip() if row else ""
        except Exception:
            return ""
    if kind in {"driver", "courier"}:
        try:
            from taxi.drivers.models import DriverProfile

            row = DriverProfile.objects.select_related("user").filter(pk=pk).first()
            if not row or not row.user:
                return ""
            return (row.user.get_full_name() or row.user.email or str(row)).strip()
        except Exception:
            return ""
    if kind == "ambassador":
        try:
            from ambassadors.models import AmbassadorIdentity

            row = AmbassadorIdentity.objects.select_related("user").filter(pk=pk).first()
            user = getattr(row, "user", None)
            if row is None or user is None:
                return ""
            return (user.get_full_name() or user.email or row.code or str(row)).strip()
        except Exception:
            return ""
    if kind == "rider":
        try:
            from django.contrib.auth import get_user_model

            row = get_user_model().objects.filter(pk=pk, is_active=True).first()
            if not row:
                return ""
            return (row.get_full_name() or row.email or str(row)).strip()
        except Exception:
            return ""
    return ""


def sanitize_recipient_link(kind, record_id, recipient_name) -> tuple[str, str]:
    """Return a record link only when it still matches the typed recipient name.

    External recipients — banks, ministries, companies, embassies — must never be
    attached to a registered account merely because a name was typed by hand.
    """
    kind = str(kind or "").strip()
    record_id = str(record_id or "").strip()
    name = str(recipient_name or "").strip()
    if not kind or not record_id or not name:
        return "", ""
    resolved = _record_name(kind, record_id)
    if not resolved or resolved != name:
        return "", ""
    return kind, record_id
