/**
 * Interactions API Client
 *
 * Handles post-mingle experience reviews, 3NF venue reviews,
 * double-blind mutual matching attendee selections, and member connections.
 */
import { apiClient } from "./client";
import {
  FriendRequestItem,
  FriendSearchCandidate,
  FriendsListResponse,
  PublicProfile,
  SafetyReportPayload,
} from "@/types";

export interface MingleFeedbackPayload {
  overall_rating: number;
  venue_rating?: number;
  comment?: string;
}

export interface VenueReviewPayload {
  rating: number;
  comment?: string;
}

export interface MingleFeedbackResponse {
  success: boolean;
  message: string;
  feedback: {
    id: string;
    overall_rating: number;
    venue_rating?: number | null;
    comment: string;
    author_name: string;
    created_at: string;
  };
}

export interface VenueReviewResponse {
  success: boolean;
  message: string;
  review: {
    id: string;
    rating: number;
    comment: string;
    author_name: string;
    created_at: string;
  };
}

export interface MingleSelectionResponse {
  success: boolean;
  message: string;
  selections_recorded: number;
  new_mutual_connections: number;
}

export interface Connection {
  id: string;
  mingle_id: string;
  mingle_title: string;
  mingle_date: string;
  matched_profile: PublicProfile;
  is_celebrated: boolean;
  notify_on_my_events?: boolean;
  created_at: string;
}

export interface PendingFeedbackPrompt {
  mingle_id: string;
  mingle_title: string;
  event_date: string;
  has_incoming_selection: boolean;
}

export async function getPendingFeedbackPrompt(): Promise<{
  success: boolean;
  pending: PendingFeedbackPrompt | null;
}> {
  const response = await apiClient.get<{
    success: boolean;
    pending: PendingFeedbackPrompt | null;
  }>("/interactions/pending-feedback/");
  return response.data;
}

export async function updateConnectionNotifications(
  connectionId: string,
  notifyOnMyEvents: boolean
): Promise<{ success: boolean; connection_id: string; notify_on_my_events: boolean }> {
  const response = await apiClient.patch<{
    success: boolean;
    connection_id: string;
    notify_on_my_events: boolean;
  }>(`/interactions/connections/${connectionId}/notifications/`, {
    notify_on_my_events: notifyOnMyEvents,
  });
  return response.data;
}

export interface ReportPayload {
  reason: string;
  details?: string;
  profile_id?: string;
  mingle_id?: string;
  venue_id?: string;
}

/**
 * Submit post-mingle experience feedback.
 * Attendance-gated: Returns 403 if member did not hold confirmed attendance.
 */
export async function submitMingleFeedback(
  mingleId: string,
  payload: MingleFeedbackPayload
): Promise<MingleFeedbackResponse> {
  const response = await apiClient.post<MingleFeedbackResponse>(
    `/mingles/${mingleId}/feedback/`,
    payload
  );
  return response.data;
}

/**
 * Submit direct 3NF review for a London venue.
 */
export async function submitVenueReview(
  venueSlugOrId: string,
  payload: VenueReviewPayload
): Promise<VenueReviewResponse> {
  const response = await apiClient.post<VenueReviewResponse>(
    `/venues/${venueSlugOrId}/reviews/`,
    payload
  );
  return response.data;
}

/**
 * Submit attendee interest selections for mutual matching.
 */
export async function submitMingleSelections(
  mingleId: string,
  targetProfileIds: string[]
): Promise<MingleSelectionResponse> {
  const response = await apiClient.post<MingleSelectionResponse>(
    `/mingles/${mingleId}/select/`,
    { target_profile_ids: targetProfileIds }
  );
  return response.data;
}

/**
 * Fetch all confirmed mutual connections for the authenticated member.
 */
export async function getMyConnections(): Promise<Connection[]> {
  const response = await apiClient.get<Connection[] | { results: Connection[] }>(
    "/interactions/connections/"
  );
  if (Array.isArray(response.data)) {
    return response.data;
  }
  return response.data.results || [];
}

/**
 * Mark a connection celebration modal as viewed.
 */
export async function markConnectionCelebrated(
  connectionId: string
): Promise<{ success: boolean; is_celebrated: boolean }> {
  const response = await apiClient.post<{ success: boolean; is_celebrated: boolean }>(
    `/interactions/connections/${connectionId}/celebrate/`
  );
  return response.data;
}

/**
 * Silently disconnect a connection without alerting the other member.
 */
export async function disconnectConnection(
  connectionId: string
): Promise<{ success: boolean; disconnected: boolean }> {
  const response = await apiClient.post<{ success: boolean; disconnected: boolean }>(
    `/interactions/connections/${connectionId}/disconnect/`
  );
  return response.data;
}

/**
 * Toggle future booking sharing on an active connection.
 */
export async function updateConnectionSharing(
  connectionId: string,
  shareFutureBookings: boolean
): Promise<{ success: boolean; share_future_bookings: boolean }> {
  const response = await apiClient.patch<{ success: boolean; share_future_bookings: boolean }>(
    `/interactions/connections/${connectionId}/sharing/`,
    { share_future_bookings: shareFutureBookings }
  );
  return response.data;
}

/**
 * List accepted friends and incoming friend requests.
 */
export async function getFriends(): Promise<FriendsListResponse> {
  const response = await apiClient.get<FriendsListResponse>("/interactions/friends/");
  return response.data;
}

/**
 * Search active members by display name or exact email (rate-limited).
 */
export async function searchFriends(
  query: string
): Promise<{ success: boolean; results: FriendSearchCandidate[] }> {
  const response = await apiClient.get<{ success: boolean; results: FriendSearchCandidate[] }>(
    `/interactions/friends/search/?q=${encodeURIComponent(query)}`
  );
  return response.data;
}

/**
 * Send a friend request to another member by profile ID or exact email.
 */
export async function sendFriendRequest(
  target: string | { to_profile_id?: string; target_email?: string }
): Promise<{
  success: boolean;
  status?: string;
  matched_member?: boolean;
  message?: string;
  friend_request?: FriendRequestItem;
}> {
  const body =
    typeof target === "string"
      ? target.includes("@")
        ? { target_email: target }
        : { to_profile_id: target }
      : target;
  const response = await apiClient.post<{
    success: boolean;
    status?: string;
    matched_member?: boolean;
    message?: string;
    friend_request?: FriendRequestItem;
  }>("/interactions/friends/request/", body);
  return response.data;
}

/**
 * Accept or decline a pending incoming friend request.
 */
export async function respondFriendRequest(
  requestId: string,
  action: "accept" | "decline"
): Promise<{ success: boolean; friend_request: FriendRequestItem }> {
  const response = await apiClient.post<{ success: boolean; friend_request: FriendRequestItem }>(
    `/interactions/friends/requests/${requestId}/respond/`,
    { action }
  );
  return response.data;
}

/**
 * Submit a safety report (optionally silently disconnecting).
 */
export async function submitSafetyReport(
  payload: SafetyReportPayload
): Promise<{ success: boolean; report: Record<string, unknown> }> {
  const response = await apiClient.post<{ success: boolean; report: Record<string, unknown> }>(
    "/interactions/report/",
    payload
  );
  return response.data;
}
