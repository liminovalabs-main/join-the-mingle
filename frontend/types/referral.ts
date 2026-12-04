/**
 * Referral reward and pending referral type definitions.
 */

export type ReferralRewardStatus =
  | "available"
  | "reserved"
  | "redeemed"
  | "expired"
  | "cancelled";

export interface ReferralReward {
  id: string;
  referrer_name: string;
  source_mingle: string;
  source_mingle_title: string;
  discount_percent: 10 | 15;
  status: ReferralRewardStatus;
  qualifying_friends_count: number;
  earned_at: string;
  expires_at: string;
  redeemed_at: string | null;
}

export interface PendingReferralFriend {
  id: string;
  display_name: string;
}

export interface MyReferralRewardsResponse {
  success: boolean;
  referral_code: string | null;
  rewards: ReferralReward[];
  pending_referrals: PendingReferralFriend[];
}
