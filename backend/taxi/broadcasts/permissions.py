from rest_framework.permissions import BasePermission

from operations.executive_permissions import user_in_groups

VIEW_GROUPS = {
    "CEO",
    "Super Admin",
    "Administrator",
    "Operations Manager",
}
# Draft/schedule management — trusted administrators.
MANAGE_GROUPS = {"CEO", "Super Admin", "Administrator"}
# Actually releasing a mass notification is restricted to the CEO circle.
SEND_GROUPS = {"CEO", "Super Admin"}
# Emergency alerts stay with the CEO circle only.
EMERGENCY_GROUPS = {"CEO", "Super Admin"}


def can_view_broadcasts(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff and user_in_groups(user, VIEW_GROUPS))


def can_manage_broadcasts(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff and user_in_groups(user, MANAGE_GROUPS))


def can_send_broadcasts(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff and user_in_groups(user, SEND_GROUPS))


def can_send_emergency(user) -> bool:
    return bool(user and user.is_authenticated and user.is_staff and user_in_groups(user, EMERGENCY_GROUPS))


class CanViewBroadcasts(BasePermission):
    def has_permission(self, request, view):
        return can_view_broadcasts(request.user)


class CanManageBroadcasts(BasePermission):
    def has_permission(self, request, view):
        if request.method in {"GET", "HEAD", "OPTIONS"}:
            return can_view_broadcasts(request.user)
        return can_manage_broadcasts(request.user)


class CanSendBroadcasts(BasePermission):
    def has_permission(self, request, view):
        return can_send_broadcasts(request.user)
