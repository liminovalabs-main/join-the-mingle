"""User account status permissions for Project Mingler."""
from rest_framework import permissions


class IsActiveAccount(permissions.BasePermission):
    """Rejects requests from suspended, blocked, or removed user accounts."""

    message = 'Your account is not active.'

    def has_permission(self, request, view) -> bool:
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return False
        return getattr(user, 'account_status', 'active') == 'active'
