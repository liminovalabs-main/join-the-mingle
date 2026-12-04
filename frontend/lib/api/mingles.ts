import { apiClient } from "./client";
import {
  Mingle,
  MingleAttendeesResponse,
  MingleFilterParams,
  PaginatedResponse,
} from "@/types/mingle";

/**
 * Fetch paginated list of live Mingle events with filtering.
 */
export async function getMingles(
  params?: MingleFilterParams
): Promise<PaginatedResponse<Mingle>> {
  const queryParams = new URLSearchParams();

  if (params?.experience_type && params.experience_type !== "all") {
    queryParams.set("experience_type", params.experience_type);
  }
  if (params?.area && params.area !== "all") {
    queryParams.set("area", params.area);
  }
  if (params?.date_from) {
    queryParams.set("date_from", params.date_from);
  }
  if (params?.date_to) {
    queryParams.set("date_to", params.date_to);
  }
  if (params?.price_max) {
    queryParams.set("price_max", String(params.price_max));
  }
  if (params?.search) {
    queryParams.set("search", params.search.trim());
  }
  if (params?.ordering) {
    queryParams.set("ordering", params.ordering);
  }
  if (params?.page) {
    queryParams.set("page", String(params.page));
  }
  if (params?.page_size) {
    queryParams.set("page_size", String(params.page_size));
  }
  if (params?.upcoming_only !== undefined) {
    queryParams.set("upcoming_only", String(params.upcoming_only));
  }
  if (params?.include_past) {
    queryParams.set("include_past", "true");
  }
  if (params?.is_curated !== undefined) {
    queryParams.set("is_curated", String(params.is_curated));
  }
  if (params?.venue) {
    queryParams.set("venue", params.venue);
  }

  const queryString = queryParams.toString();
  const url = queryString ? `/mingles/?${queryString}` : "/mingles/";

  const response = await apiClient.get<PaginatedResponse<Mingle>>(url);
  return response.data;
}

/**
 * Fetch full details of a specific Mingle event.
 */
export async function getMingle(id: string): Promise<Mingle> {
  const response = await apiClient.get<Mingle>(`/mingles/${id}/`);
  return response.data;
}

/**
 * Fetch confirmed attendee list for a Mingle (UK GDPR sanitized).
 */
export async function getMingleAttendees(
  id: string
): Promise<MingleAttendeesResponse> {
  const response = await apiClient.get<MingleAttendeesResponse>(
    `/mingles/${id}/attendees/`
  );
  return response.data;
}

/**
 * Join the waitlist for a sold-out published mingle.
 */
export async function joinMingleWaitlist(
  mingleId: string
): Promise<{ success: boolean; waitlist_id: string; mingle_id: string }> {
  const response = await apiClient.post<{ success: boolean; waitlist_id: string; mingle_id: string }>(
    `/mingles/${mingleId}/waitlist/`
  );
  return response.data;
}

/**
 * Leave the waitlist for a mingle.
 */
export async function leaveMingleWaitlist(
  mingleId: string
): Promise<{ success: boolean }> {
  const response = await apiClient.delete<{ success: boolean }>(
    `/mingles/${mingleId}/waitlist/`
  );
  return response.data;
}

/**
 * Submit an experience proposal for a managed venue.
 */
export async function submitMingleProposal(
  data: FormData | Record<string, unknown>
): Promise<Mingle> {
  const response = await apiClient.post<Mingle>("/mingles/submit/", data);
  return response.data;
}

