"""Serializers for referral rewards."""
from rest_framework import serializers

from apps.referrals.models import ReferralReward


class ReferralRewardSerializer(serializers.ModelSerializer):
    """Serializer for member referral rewards."""

    source_mingle_title = serializers.CharField(source='source_mingle.title', read_only=True)
    referrer_name = serializers.CharField(source='referrer.display_name', read_only=True)
    qualifying_friends_count = serializers.SerializerMethodField()

    class Meta:
        model = ReferralReward
        fields = [
            'id',
            'referrer_name',
            'source_mingle',
            'source_mingle_title',
            'discount_percent',
            'status',
            'qualifying_friends_count',
            'earned_at',
            'expires_at',
            'redeemed_at',
        ]
        read_only_fields = fields

    def get_qualifying_friends_count(self, obj: ReferralReward) -> int:
        return obj.qualifying_friends.count()
