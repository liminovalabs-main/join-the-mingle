from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed


class ActiveAccountJWTAuthentication(JWTAuthentication):
    """JWT authentication that rejects suspended, blocked, or removed accounts immediately."""

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if hasattr(user, 'lift_expired_suspension_if_needed'):
            user.lift_expired_suspension_if_needed()
        if getattr(user, 'account_status', 'active') != 'active':
            raise AuthenticationFailed(
                'Your account is not active. Please contact support.',
                code='account_inactive',
            )
        return user
