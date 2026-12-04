/**
 * Referral rewards API client.
 */
import { apiClient } from "./client";
import { MyReferralRewardsResponse } from "@/types/referral";

export async function getMyReferralRewards(): Promise<MyReferralRewardsResponse> {
  const res = await apiClient.get<MyReferralRewardsResponse>("/referrals/my-rewards/");
  return res.data;
}
