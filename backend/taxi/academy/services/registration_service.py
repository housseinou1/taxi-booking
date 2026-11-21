"""Academy student registration — identity validation, dedup, issuance.

Policy:
- One registration per user account; a second submission returns the existing
  record idempotently ONLY when the national-id digest matches — a mismatched
  identity on the same account is rejected.
- Duplicate *identities* across accounts are blocked by the UNIQUE constraint
  on ``national_id_hash`` (one national ID = one student).
- The national ID is stored as Fernet ciphertext + HMAC digest only.
"""

from __future__ import annotations

import re
from datetime import date

from django.db import IntegrityError, transaction

from academy.models import AcademyStudent, generate_student_number
from academy.services import identity_crypto


class RegistrationError(ValueError):
    """Raised when a registration request violates identity policy."""


_MAX_RETRIES = 5
_NID_PATTERN = re.compile(r"^[A-Z0-9]{5,25}$")
_MIN_AGE_YEARS = 10
_MAX_AGE_YEARS = 120


def is_registered(user) -> bool:
    return AcademyStudent.objects.filter(user=user).exists()


def student_for(user) -> AcademyStudent | None:
    return getattr(user, "academy_student", None)


def _validate_dob(raw) -> date:
    if isinstance(raw, date):
        dob = raw
    else:
        try:
            dob = date.fromisoformat(str(raw))
        except ValueError:
            raise RegistrationError("Date of birth must be a valid YYYY-MM-DD date.")
    today = date.today()
    age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    if dob >= today:
        raise RegistrationError("Date of birth must be in the past.")
    if age < _MIN_AGE_YEARS or age > _MAX_AGE_YEARS:
        raise RegistrationError(
            f"Student age must be between {_MIN_AGE_YEARS} and {_MAX_AGE_YEARS} years."
        )
    return dob


def register_student(
    user,
    *,
    first_name: str,
    last_name: str,
    date_of_birth,
    id_type: str,
    national_id: str,
) -> tuple[AcademyStudent, bool]:
    """Register ``user`` as an Academy student. Returns (student, created)."""
    first_name = (first_name or "").strip()
    last_name = (last_name or "").strip()
    if not first_name or not last_name:
        raise RegistrationError("Legal first name and last name are required.")
    if id_type not in {code for code, _ in AcademyStudent.ID_TYPE_CHOICES}:
        raise RegistrationError("Identification type must be 'nin' or 'passport'.")

    normalized_id = identity_crypto.normalize_national_id(national_id)
    if not _NID_PATTERN.match(normalized_id):
        raise RegistrationError(
            "Identification number must be 5–25 letters/digits."
        )
    dob = _validate_dob(date_of_birth)
    digest = identity_crypto.national_id_digest(id_type, normalized_id)

    existing = student_for(user)
    if existing is not None:
        if existing.national_id_hash == digest:
            return existing, False
        raise RegistrationError(
            "This account is already registered under a different identity."
        )

    if AcademyStudent.objects.filter(national_id_hash=digest).exists():
        raise RegistrationError(
            "This identification number is already registered to a student account."
        )

    encrypted = identity_crypto.encrypt_national_id(normalized_id)
    last_error = None
    for _attempt in range(_MAX_RETRIES):
        try:
            with transaction.atomic():
                student = AcademyStudent.objects.create(
                    user=user,
                    student_number=generate_student_number(),
                    first_name=first_name,
                    last_name=last_name,
                    date_of_birth=dob,
                    id_type=id_type,
                    national_id_encrypted=encrypted,
                    national_id_hash=digest,
                )
                return student, True
        except IntegrityError as exc:
            last_error = exc  # number collision or a registration race — retry
    raise RegistrationError(
        f"Could not complete registration after {_MAX_RETRIES} attempts: {last_error}"
    )
