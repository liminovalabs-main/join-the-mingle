"""Views for member referral rewards."""
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.bookings.models import Booking
from apps.referrals.models import ReferralReward
from apps.referrals.serializers import ReferralRewardSerializer
from apps.users.models import Profile
from apps.users.permissions import IsActiveAccount


class MyReferralRewardsView(APIView):
    """Return the authenticated member's referral code, rewards, and pending referrals."""

    permission_classes = [permissions.IsAuthenticated, IsActiveAccount]

    def get(self, request):
        import secrets

        profile = request.user.profile
        if not profile.referral_code:
            for _ in range(5):
                candidate = f"MING-{secrets.token_hex(4).upper()}"
                if not Profile.objects.filter(referral_code=candidate).exists():
                    profile.referral_code = candidate
                    profile.save(update_fields=['referral_code'])
                    break
        rewards = (
            ReferralReward.objects.filter(referrer=profile)
            .select_related('source_mingle', 'referrer')
            .prefetch_related('qualifying_friends')
            .order_by('expires_at')
        )

        # Referred friends who haven't yet completed a settled confirmed booking
        settled_friend_ids = set(
            Booking.objects.filter(
                profile__referred_by=profile,
                status='confirmed',
                captured_at__isnull=False,
            ).values_list('profile_id', flat=True)
        )
        pending_friends = Profile.objects.filter(
            referred_by=profile,
            user__account_status='active',
        ).exclude(id__in=settled_friend_ids)

        return Response(
            {
                'success': True,
                'referral_code': profile.referral_code,
                'rewards': ReferralRewardSerializer(rewards, many=True).data,
                'pending_referrals': [
                    {'id': str(p.id), 'display_name': p.display_name}
                    for p in pending_friends
                ],
            },
            status=status.HTTP_200_OK,
        )
