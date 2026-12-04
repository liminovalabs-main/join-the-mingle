/**
 * Friend requests, silent disconnect, and safety report type definitions.
 */
import { PublicProfile } from "./auth";

export type FriendRequestStatus = "pending" | "accepted" | "rejected";

export interface FriendRequestItem {
  id: string;
  sender: PublicProfile;
  receiver: PublicProfile;
  status: FriendRequestStatus;
  created_at: string;
  updated_at: string;
}

export interface FriendSearchCandidate extends PublicProfile {
  is_connected_friend?: boolean;
  matched_by_email?: boolean;
}

export interface FriendsListResponse {
  success: boolean;
  friends: PublicProfile[];
  incoming_requests: FriendRequestItem[];
  outgoing_requests?: FriendRequestItem[];
}

export type SafetyReportReason =
  | "harassment"
  | "inappropriate_behaviour"
  | "safety_concern"
  | "inaccurate_profile"
  | "other";

export interface SafetyReportPayload {
  reported_profile_id: string;
  mingle_id?: string;
  reason: SafetyReportReason;
  details: string;
  also_disconnect?: boolean;
}
