"""Official Moosyl bank-app identifiers for customer collection.

Source: Moosyl React Native SDK (docs.moosyl.com). ``method.method`` is one of
``bankily``, ``sedad``, ``masrivi``, ``bim_bank``, ``bci_pay`` or ``amanty``.

Moosyl collects into YALA's own account. It does not pay drivers, couriers or
ambassadors, so none of these codes are withdrawal methods.
"""

from __future__ import annotations

COLLECTION_METHODS = (
    {"code": "bankily", "label": "Bankily", "moosyl_type": "bankily"},
    {"code": "sedad", "label": "Sedad", "moosyl_type": "sedad"},
    {"code": "masravi", "label": "Masrvi", "moosyl_type": "masrivi"},
    {"code": "bim_bank", "label": "BimBank", "moosyl_type": "bim_bank"},
    {"code": "bci_pay", "label": "BCI Pay", "moosyl_type": "bci_pay"},
    {"code": "amanty", "label": "Amanty", "moosyl_type": "amanty"},
)

COLLECTION_CODES = tuple(row["code"] for row in COLLECTION_METHODS)

# Spellings Moosyl or older YALA records may send, folded onto our code.
TYPE_ALIASES = {
    "masrivi": "masravi",
    "masrvi": "masravi",
    "seddad": "sedad",
    "bimbank": "bim_bank",
    "bim-bank": "bim_bank",
    "bcipay": "bci_pay",
    "bci-pay": "bci_pay",
    "bci": "bci_pay",
}

RIDE_METHOD = {
    "masravi": "masrvi",
    "sedad": "seddad",
}


def canonical_code(value: str) -> str:
    token = str(value or "").strip().lower()
    return TYPE_ALIASES.get(token, token)


def ride_method_for(code: str) -> str:
    """Ride ledger spelling for a collection method, or an empty string."""
    row = collection_by_code(code)
    if row is None:
        return ""
    return RIDE_METHOD.get(row["code"], row["code"])


def delivery_method_for(code: str) -> str:
    """Delivery ledger spelling for a collection method, or an empty string."""
    row = collection_by_code(code)
    return row["code"] if row else ""


def is_collection_ledger_method(method: str) -> bool:
    return collection_by_code(method) is not None


def collection_by_code(code: str) -> dict | None:
    wanted = canonical_code(code)
    return next((row for row in COLLECTION_METHODS if row["code"] == wanted), None)


def active_collection_codes() -> list[str]:
    """Codes the CEO has not switched off. Missing rows stay active."""
    from .models import MoosylMethodSetting

    disabled = set(
        MoosylMethodSetting.objects.filter(is_active=False).values_list("code", flat=True)
    )
    return [code for code in COLLECTION_CODES if code not in disabled]


def method_rows(active_codes: list[str] | None = None) -> list[dict]:
    active = set(active_codes if active_codes is not None else active_collection_codes())
    return [
        {
            "code": row["code"],
            "label": row["label"],
            "moosyl_type": row["moosyl_type"],
            "collection": True,
            "payouts": False,
            "active": row["code"] in active,
        }
        for row in COLLECTION_METHODS
    ]
