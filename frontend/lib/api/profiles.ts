import { apiClient } from "@/lib/api/client";
import { PrivateProfile, PublicProfile } from "@/types/auth";

export interface AttendingMingleSummary {
  id: string;
  title: string;
  experience_type?: string;
  event_date: string;
  start_time: string;
  hero_image?: string;
  venue_name: string;
  venue_area: string;
}

export interface PublicProfileDetailResponse {
  success: boolean;
  profile: PublicProfile;
  attending_mingles?: AttendingMingleSummary[];
}

export interface PublicProfilesBatchResponse {
  success: boolean;
  profiles: PublicProfile[];
}

export interface UpdateMyProfilePayload {
  display_name?: string;
  legal_first_name?: string;
  legal_last_name?: string;
  gender?: string;
  relationship_status?: string;
  share_relationship_status?: boolean;
  date_of_birth?: string;
  mobile_number?: string;
  share_bookings_default?: boolean;
  marketing_consent?: boolean;
  bio?: string;
  interests?: string[];
  instagram_handle?: string;
  linkedin_url?: string;
  sound_enabled?: boolean;
  notifications_enabled?: boolean;
}

export async function updateMyProfile(
  payload: UpdateMyProfilePayload
): Promise<{ success: boolean; profile: PrivateProfile }> {
  const response = await apiClient.patch<{ success: boolean; profile: PrivateProfile }>(
    "/profiles/me/",
    payload
  );
  return response.data;
}

/**
 * Fetch a single sanitized public attendee profile by UUID.
 * UK GDPR Compliant: DOB, email, and private settings are omitted.
 */
export async function getPublicProfile(id: string): Promise<PublicProfileDetailResponse> {
  const response = await apiClient.get<PublicProfileDetailResponse>(`/profiles/${id}/`);
  return response.data;
}

/**
 * Batch-fetch sanitized public profiles by array of UUIDs.
 */
export async function getPublicProfiles(ids: string[]): Promise<PublicProfile[]> {
  if (!ids || ids.length === 0) return [];
  const response = await apiClient.get<PublicProfilesBatchResponse>(
    `/profiles/public/?ids=${encodeURIComponent(ids.join(","))}`
  );
  return response.data?.profiles || [];
}
