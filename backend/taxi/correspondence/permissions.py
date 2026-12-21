from rest_framework.permissions import BasePermission

from operations.executive_permissions import user_in_groups

VIEW_GROUPS = {
    "CEO",
    "Super Admin",
    "Administrator",
    "HR Manager",
    "HR Staff",
    "Finance Manager",
    "Operations Manager",
}
EDIT_GROUPS = {
    "CEO",
    "Super Admin",
    "Administrator",
    "HR Manager",
    "Finance Manager",
    "Operations Manager",
}
APPROVE_GROUPS = {"CEO", "Super Admin", "Administrator"}
CEO_GROUPS = {"CEO", "Super Admin"}


def can_view_correspondence(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff and user_in_groups(user, VIEW_GROUPS | CEO_GROUPS))


def can_edit_correspondence(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff and user_in_groups(user, EDIT_GROUPS | CEO_GROUPS))


def can_approve_correspondence(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff and user_in_groups(user, APPROVE_GROUPS))


def can_apply_ceo_signature(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff and user_in_groups(user, CEO_GROUPS))


def can_configure_company_identity(user) -> bool:
    return can_apply_ceo_signature(user)


def can_view_confidential(user) -> bool:
    return can_approve_correspondence(user) or can_apply_ceo_signature(user)


class CanViewCorrespondence(BasePermission):
    def has_permission(self, request, view):
        return can_view_correspondence(request.user)


class CanEditCorrespondence(BasePermission):
    def has_permission(self, request, view):
        if request.method in {"GET", "HEAD", "OPTIONS"}:
            return can_view_correspondence(request.user)
        return can_edit_correspondence(request.user)


class CanConfigureCompanyIdentity(BasePermission):
    def has_permission(self, request, view):
        if request.method in {"GET", "HEAD", "OPTIONS"}:
            return can_view_correspondence(request.user)
        return can_configure_company_identity(request.user)
