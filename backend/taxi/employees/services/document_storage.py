"""Private storage for employment contracts and employee documents.

Files live under PROTECTED_MEDIA_ROOT and are served only by an HR-gated view.
"""

from __future__ import annotations

import uuid
from pathlib import Path

from django.conf import settings

PDF = b"%PDF"
JPEG = b"\xff\xd8\xff"
PNG = b"\x89PNG\r\n\x1a\n"
MAX_BYTES = 8 * 1024 * 1024


class DocumentStorageError(Exception):
    """The upload is not an accepted contract or employee document."""


def _root() -> Path:
    root = Path(settings.PROTECTED_MEDIA_ROOT) / "employee_documents"
    root.mkdir(parents=True, exist_ok=True)
    return root


def store_document(uploaded) -> str:
    raw = uploaded.read()
    if not raw or len(raw) > MAX_BYTES:
        raise DocumentStorageError("The document must be a PDF, JPEG, or PNG under 8 MB.")
    if raw.startswith(PDF):
        ext = ".pdf"
    elif raw.startswith(JPEG):
        ext = ".jpg"
    elif raw.startswith(PNG):
        ext = ".png"
    else:
        raise DocumentStorageError("Only PDF, JPEG, and PNG documents are accepted.")
    key = f"{uuid.uuid4().hex}{ext}"
    (_root() / key).write_bytes(raw)
    return key


def open_document(key: str):
    if not key or "/" in key or "\\" in key or ".." in key:
        raise DocumentStorageError("Unknown document.")
    path = _root() / key
    if not path.is_file():
        raise DocumentStorageError("Unknown document.")
    return path
