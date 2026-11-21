"""Phase 39 — YALA Academy permissions."""

from rest_framework.permissions import BasePermission

from operations.executive_permissions import (
    IsAcademyAdminStaff,
    IsAcademyReportStaff,
    can_manage_academy,
    can_view_academy_reports,
    user_in_groups,
)

# Backward-compatible aliases used by views.
IsAcademyAdmin = IsAcademyAdminStaff
IsCEOrAdmin = IsAcademyReportStaff

# Phase 3 — print approval is a dedicated role, deliberately narrower than
# academy admin: physical certificates may only be approved for printing by
# authorized personnel (CEO / Super Admin / designated Print Manager).
ACADEMY_PRINT_APPROVER_GROUPS = {"CEO", "Super Admin", "Print Manager"}


class IsAcademyPrintApprover(BasePermission):
    """Authorized personnel for approving physical certificate printing."""

    def has_permission(self, request, view):
        return user_in_groups(request.user, ACADEMY_PRINT_APPROVER_GROUPS)


# Phase 3.5 — national-ID ciphertext may be decrypted only by a narrow
# custodian tier, deliberately smaller than academy admin or report staff.
ACADEMY_IDENTITY_CUSTODIAN_GROUPS = {"CEO", "Super Admin", "HR"}


class IsIdentityCustodian(BasePermission):
    """Decrypt student national IDs — CEO / Super Admin / HR only."""

    def has_permission(self, request, view):
        return user_in_groups(request.user, ACADEMY_IDENTITY_CUSTODIAN_GROUPS)


__all__ = [
    "ACADEMY_IDENTITY_CUSTODIAN_GROUPS",
    "ACADEMY_PRINT_APPROVER_GROUPS",
    "IsAcademyAdmin",
    "IsCEOrAdmin",
    "IsAcademyAdminStaff",
    "IsAcademyPrintApprover",
    "IsIdentityCustodian",
    "IsAcademyReportStaff",
    "can_manage_academy",
    "can_view_academy_reports",
]
