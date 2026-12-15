import { apiClient } from "./client";
import {
  AdminActionCenterCounts,
  AdminAuditLogItem,
  AdminBookingItem,
  AdminBookingsSummary,
  AdminFeedbackItem,
  AdminGlobalCommsLogItem,
  AdminMingleOperatorItem,
  AdminMingleRosterResponse,
  AdminPartnerEnquiryItem,
  AdminSMSBroadcastItem,
  AdminSafetyReportItem,
  AdminSupportEnquiryItem,
  AdminUserSummary,
  AdminVenueItem,
  AnalyticsCohortsResponse,
  AnalyticsFilterParams,
  AnalyticsFinancials,
  AnalyticsMingleRow,
  AnalyticsOverview,
  AnalyticsPipeline,
  AnalyticsReferralSummary,
  CommissionSettingsResponse,
  IdentityReviewItem,
  MingleApprovalItem,
  NotificationDeliveryLogItem,
  PlatformSettingAudit,
  VenueApprovalItem,
} from "@/types/admin";
import { ReferralReward } from "@/types/referral";
import { PaginatedResponse } from "@/types/mingle";

/**
 * Fetch pending venue registration applications awaiting founder approval.
 */
export async function getPendingVenues(
  page: number = 1
): Promise<PaginatedResponse<VenueApprovalItem>> {
  const response = await apiClient.get<PaginatedResponse<VenueApprovalItem>>(
    `/admin/approvals/venues/?page=${page}`
  );
  return response.data;
}

/**
 * Approve or reject a pending venue application.
 */
export async function decideVenue(
  id: string,
  action: "approve" | "reject"
): Promise<VenueApprovalItem> {
  const response = await apiClient.post<VenueApprovalItem>(
    `/admin/approvals/venues/${id}/`,
    { action }
  );
  return response.data;
}

/**
 * Fetch submitted Mingle experience proposals awaiting founder curation.
 */
export async function getPendingMingles(
  page: number = 1
): Promise<PaginatedResponse<MingleApprovalItem>> {
  const response = await apiClient.get<PaginatedResponse<MingleApprovalItem>>(
    `/admin/approvals/mingles/?page=${page}`
  );
  return response.data;
}

/**
 * Approve, request changes, or reject a submitted Mingle experience proposal.
 */
export async function decideMingle(
  id: string,
  action: "approve" | "changes_requested" | "reject",
  curatorNotes: string = ""
): Promise<MingleApprovalItem> {
  const response = await apiClient.post<MingleApprovalItem>(
    `/admin/approvals/mingles/${id}/`,
    {
      action,
      curator_notes: curatorNotes,
    }
  );
  return response.data;
}

/**
 * Fetch current platform commission percentage and historical audit trail.
 */
export async function getCommissionSettings(): Promise<CommissionSettingsResponse> {
  const response = await apiClient.get<CommissionSettingsResponse>(
    "/admin/platform-settings/commission/"
  );
  return response.data;
}

/**
 * Dynamically adjust platform commission rate with audit log notes.
 */
export async function updateCommissionRate(
  commissionRate: number,
  notes: string = ""
): Promise<{
  success: boolean;
  message: string;
  setting: PlatformSettingAudit;
}> {
  const response = await apiClient.patch<{
    success: boolean;
    message: string;
    setting: PlatformSettingAudit;
  }>("/admin/platform-settings/commission/", {
    commission_rate: commissionRate,
    notes,
  });
  return response.data;
}

/**
 * Update a named platform setting (booking_fee, vat_registered, vat_rate, vat_model).
 */
export async function updatePlatformSetting(
  key: string,
  value: unknown,
  notes: string = ""
): Promise<{ success: boolean; message: string; setting: PlatformSettingAudit }> {
  const response = await apiClient.patch<{
    success: boolean;
    message: string;
    setting: PlatformSettingAudit;
  }>("/admin/platform-settings/", { key, value, notes });
  return response.data;
}

export async function getAdminMingles(): Promise<{
  success: boolean;
  results: AdminMingleOperatorItem[];
}> {
  const res = await apiClient.get<{ success: boolean; results: AdminMingleOperatorItem[] }>(
    "/admin/mingles/"
  );
  return res.data;
}

export async function updateAdminMingle(
  id: string,
  payload: FormData | Partial<AdminMingleOperatorItem>
): Promise<{ success: boolean; mingle: AdminMingleOperatorItem }> {
  const res = await apiClient.patch<{ success: boolean; mingle: AdminMingleOperatorItem }>(
    `/admin/mingles/${id}/`,
    payload,
    payload instanceof FormData ? { headers: { "Content-Type": "multipart/form-data" } } : undefined
  );
  return res.data;
}

export async function cancelAdminMingle(
  id: string
): Promise<{ success: boolean; status: string }> {
  const res = await apiClient.post<{ success: boolean; status: string }>(
    `/admin/mingles/${id}/cancel/`
  );
  return res.data;
}

export async function getMingleSMSHistory(id: string): Promise<{
  success: boolean;
  broadcasts: AdminSMSBroadcastItem[];
  delivery_logs: NotificationDeliveryLogItem[];
}> {
  const res = await apiClient.get<{
    success: boolean;
    broadcasts: AdminSMSBroadcastItem[];
    delivery_logs: NotificationDeliveryLogItem[];
  }>(`/admin/mingles/${id}/sms/`);
  return res.data;
}

export async function sendMingleSMS(
  id: string,
  targetGroup: "confirmed" | "confirmed_and_held",
  message: string
): Promise<{ success: boolean; broadcast_id: string; recipient_count: number }> {
  const res = await apiClient.post<{
    success: boolean;
    broadcast_id: string;
    recipient_count: number;
  }>(`/admin/mingles/${id}/sms/`, { target_group: targetGroup, message });
  return res.data;
}

export async function getAdminUsers(): Promise<{
  success: boolean;
  results: AdminUserSummary[];
}> {
  const res = await apiClient.get<{ success: boolean; results: AdminUserSummary[] }>(
    "/admin/users/"
  );
  return res.data;
}

export async function moderateAdminUser(
  userId: string,
  action: "suspend" | "block" | "remove" | "reactivate",
  reason: string = "",
  options?: { duration_days?: number; permanent?: boolean }
): Promise<{
  success: boolean;
  user_id: string;
  account_status: string;
  suspended_until?: string | null;
  is_permanent_suspension?: boolean;
}> {
  const payload: Record<string, unknown> = { action, reason };
  if (options?.permanent !== undefined) {
    payload.permanent = options.permanent;
  }
  if (!options?.permanent && options?.duration_days !== undefined) {
    payload.duration_days = options.duration_days;
  }
  const res = await apiClient.post<{
    success: boolean;
    user_id: string;
    account_status: string;
    suspended_until?: string | null;
    is_permanent_suspension?: boolean;
  }>(`/admin/users/${userId}/moderate/`, payload);
  return res.data;
}

export async function getIdentityReviews(): Promise<{
  success: boolean;
  results: IdentityReviewItem[];
}> {
  const res = await apiClient.get<{ success: boolean; results: IdentityReviewItem[] }>(
    "/admin/identity-reviews/"
  );
  return res.data;
}

export async function resolveIdentityReview(
  profileId: string,
  decision: "approve" | "reject" | "clear_name_flag",
  correctedDob?: string | null
): Promise<{ success: boolean; profile_id: string; identity_status: string }> {
  const res = await apiClient.post<{
    success: boolean;
    profile_id: string;
    identity_status: string;
  }>(`/admin/identity-reviews/${profileId}/resolve/`, {
    decision,
    ...(correctedDob ? { corrected_dob: correctedDob } : {}),
  });
  return res.data;
}

export async function getAdminReferrals(): Promise<{
  success: boolean;
  summary: AnalyticsReferralSummary;
  rewards: ReferralReward[];
}> {
  const res = await apiClient.get<{
    success: boolean;
    summary: AnalyticsReferralSummary;
    rewards: ReferralReward[];
  }>("/admin/referrals/");
  return res.data;
}

export async function getAnalyticsOverview(
  params?: AnalyticsFilterParams
): Promise<{ success: boolean } & AnalyticsOverview> {
  const res = await apiClient.get<{ success: boolean } & AnalyticsOverview>(
    "/admin/analytics/overview/",
    { params }
  );
  return res.data;
}

export async function getAnalyticsMingles(
  params?: AnalyticsFilterParams
): Promise<{
  success: boolean;
  mingles: AnalyticsMingleRow[];
}> {
  const res = await apiClient.get<{ success: boolean; mingles: AnalyticsMingleRow[] }>(
    "/admin/analytics/mingles/",
    { params }
  );
  return res.data;
}

export async function getAnalyticsPipeline(
  params?: AnalyticsFilterParams
): Promise<{ success: boolean } & AnalyticsPipeline> {
  const res = await apiClient.get<{ success: boolean } & AnalyticsPipeline>(
    "/admin/analytics/pipeline/",
    { params }
  );
  return res.data;
}

export async function getAnalyticsFinancials(
  params?: AnalyticsFilterParams
): Promise<{ success: boolean } & AnalyticsFinancials> {
  const res = await apiClient.get<{ success: boolean } & AnalyticsFinancials>(
    "/admin/analytics/financials/",
    { params }
  );
  return res.data;
}

export async function getAnalyticsCohorts(
  params?: AnalyticsFilterParams
): Promise<AnalyticsCohortsResponse> {
  const res = await apiClient.get<AnalyticsCohortsResponse>("/admin/analytics/cohorts/", {
    params,
  });
  return res.data;
}

export async function getAdminActionCenter(): Promise<{
  success: boolean;
  counts: AdminActionCenterCounts;
}> {
  const res = await apiClient.get<{ success: boolean; counts: AdminActionCenterCounts }>(
    "/admin/action-center/"
  );
  return res.data;
}

export async function createAdminMingle(
  payload: FormData | Record<string, unknown>
): Promise<{ success: boolean; mingle: AdminMingleOperatorItem }> {
  const res = await apiClient.post<{ success: boolean; mingle: AdminMingleOperatorItem }>(
    "/admin/mingles/",
    payload,
    payload instanceof FormData ? { headers: { "Content-Type": "multipart/form-data" } } : undefined
  );
  return res.data;
}

export async function duplicateAdminMingle(
  id: string
): Promise<{ success: boolean; mingle: AdminMingleOperatorItem }> {
  const res = await apiClient.post<{ success: boolean; mingle: AdminMingleOperatorItem }>(
    `/admin/mingles/${id}/duplicate/`
  );
  return res.data;
}

export async function getAdminMingleRoster(id: string): Promise<AdminMingleRosterResponse> {
  const res = await apiClient.get<AdminMingleRosterResponse>(`/admin/mingles/${id}/roster/`);
  return res.data;
}

export async function getAdminBookings(params?: {
  status?: string;
  mingle_id?: string;
  q?: string;
}): Promise<{
  success: boolean;
  summary: AdminBookingsSummary;
  results: AdminBookingItem[];
}> {
  const res = await apiClient.get<{
    success: boolean;
    summary: AdminBookingsSummary;
    results: AdminBookingItem[];
  }>("/admin/bookings/", { params });
  return res.data;
}

export async function toggleBookingNoShow(
  bookingId: string,
  isKnownNoShow: boolean,
  reason: string
): Promise<{ success: boolean; booking_id: string; is_known_no_show: boolean }> {
  const res = await apiClient.post<{
    success: boolean;
    booking_id: string;
    is_known_no_show: boolean;
  }>(`/admin/bookings/${bookingId}/no-show/`, {
    is_known_no_show: isKnownNoShow,
    reason,
  });
  return res.data;
}

export async function overrideBookingRefund(
  bookingId: string,
  reason: string
): Promise<{ success: boolean; booking_id: string; status: string }> {
  const res = await apiClient.post<{ success: boolean; booking_id: string; status: string }>(
    `/admin/bookings/${bookingId}/refund-override/`,
    { reason }
  );
  return res.data;
}

export async function extendBookingHold(
  bookingId: string,
  extraHours: number,
  reason: string
): Promise<{ success: boolean; booking_id: string; hold_expires_at: string | null }> {
  const res = await apiClient.post<{
    success: boolean;
    booking_id: string;
    hold_expires_at: string | null;
  }>(`/admin/bookings/${bookingId}/extend-hold/`, {
    extra_hours: extraHours,
    reason,
  });
  return res.data;
}

export async function getAdminVenues(): Promise<{ success: boolean; results: AdminVenueItem[] }> {
  const res = await apiClient.get<{ success: boolean; results: AdminVenueItem[] }>(
    "/admin/venues/"
  );
  return res.data;
}

export async function createAdminVenue(
  payload: FormData | Record<string, unknown>
): Promise<{ success: boolean; id: string; name: string }> {
  const res = await apiClient.post<{ success: boolean; id: string; name: string }>(
    "/admin/venues/",
    payload,
    payload instanceof FormData ? { headers: { "Content-Type": "multipart/form-data" } } : undefined
  );
  return res.data;
}

export async function updateAdminVenue(
  id: string,
  payload: FormData | Record<string, unknown>
): Promise<{ success: boolean; id: string; name: string; commission_rate: number }> {
  const res = await apiClient.patch<{
    success: boolean;
    id: string;
    name: string;
    commission_rate: number;
  }>(
    `/admin/venues/${id}/`,
    payload,
    payload instanceof FormData ? { headers: { "Content-Type": "multipart/form-data" } } : undefined
  );
  return res.data;
}

export async function getAdminPartnerEnquiries(): Promise<{
  success: boolean;
  results: AdminPartnerEnquiryItem[];
}> {
  const res = await apiClient.get<{ success: boolean; results: AdminPartnerEnquiryItem[] }>(
    "/admin/partner-enquiries/"
  );
  return res.data;
}

export async function updateAdminPartnerEnquiry(
  id: string,
  payload: { status?: string; admin_notes?: string }
): Promise<{ success: boolean; id: string; status: string }> {
  const res = await apiClient.patch<{ success: boolean; id: string; status: string }>(
    `/admin/partner-enquiries/${id}/`,
    payload
  );
  return res.data;
}

export async function getAdminSafetyReports(): Promise<{
  success: boolean;
  results: AdminSafetyReportItem[];
}> {
  const res = await apiClient.get<{ success: boolean; results: AdminSafetyReportItem[] }>(
    "/admin/safety-reports/"
  );
  return res.data;
}

export async function updateAdminSafetyReport(
  id: string,
  payload: { status?: string; admin_notes?: string }
): Promise<{ success: boolean; id: string; status: string }> {
  const res = await apiClient.patch<{ success: boolean; id: string; status: string }>(
    `/admin/safety-reports/${id}/`,
    payload
  );
  return res.data;
}

export async function getAdminSupportEnquiries(): Promise<{
  success: boolean;
  results: AdminSupportEnquiryItem[];
}> {
  const res = await apiClient.get<{ success: boolean; results: AdminSupportEnquiryItem[] }>(
    "/admin/support-enquiries/"
  );
  return res.data;
}

export async function updateAdminSupportEnquiry(
  id: string,
  payload: { status?: string; admin_notes?: string }
): Promise<{ success: boolean; id: string; status: string }> {
  const res = await apiClient.patch<{ success: boolean; id: string; status: string }>(
    `/admin/support-enquiries/${id}/`,
    payload
  );
  return res.data;
}

export async function getAdminFeedback(): Promise<{
  success: boolean;
  results: AdminFeedbackItem[];
}> {
  const res = await apiClient.get<{ success: boolean; results: AdminFeedbackItem[] }>(
    "/admin/feedback/"
  );
  return res.data;
}

export async function getAdminCommsLogs(params?: {
  channel?: string;
  status?: string;
}): Promise<{ success: boolean; results: AdminGlobalCommsLogItem[] }> {
  const res = await apiClient.get<{ success: boolean; results: AdminGlobalCommsLogItem[] }>(
    "/admin/comms-logs/",
    { params }
  );
  return res.data;
}

export async function grantManualReferralReward(payload: {
  profile_id: string;
  mingle_id: string;
  discount_percent: 10 | 15;
  reason: string;
}): Promise<{ success: boolean; reward: ReferralReward }> {
  const res = await apiClient.post<{ success: boolean; reward: ReferralReward }>(
    "/admin/referrals/grant/",
    payload
  );
  return res.data;
}

export async function revokeReferralReward(
  id: string,
  reason: string
): Promise<{ success: boolean; id: string; status: string }> {
  const res = await apiClient.post<{ success: boolean; id: string; status: string }>(
    `/admin/referrals/${id}/revoke/`,
    { reason }
  );
  return res.data;
}

export async function getAdminAuditLogs(params?: {
  target_type?: string;
  q?: string;
}): Promise<{ success: boolean; results: AdminAuditLogItem[] }> {
  const res = await apiClient.get<{ success: boolean; results: AdminAuditLogItem[] }>(
    "/admin/audit-logs/",
    { params }
  );
  return res.data;
}

export async function getSystemHealth(): Promise<{
  status: string;
  components: { database: string; cache: string };
}> {
  const res = await apiClient.get<{
    status: string;
    components: { database: string; cache: string };
  }>("/health/");
  return res.data;
}

export async function deleteAdminMingle(
  mingleId: string
): Promise<{ success: boolean; deleted_id: string }> {
  const res = await apiClient.delete<{ success: boolean; deleted_id: string }>(
    `/admin/mingles/${mingleId}/`
  );
  return res.data;
}

export async function deleteAdminVenue(
  venueId: string,
  cascade = false
): Promise<{ success: boolean; deleted_id: string }> {
  const query = cascade ? "?cascade=true" : "";
  const res = await apiClient.delete<{ success: boolean; deleted_id: string }>(
    `/admin/venues/${venueId}/${query}`
  );
  return res.data;
}

export async function getAdminCategories(): Promise<{
  success: boolean;
  results: Array<{ id: string; slug: string; label: string; display_order: number }>;
}> {
  const res = await apiClient.get<{
    success: boolean;
    results: Array<{ id: string; slug: string; label: string; display_order: number }>;
  }>("/admin/categories/");
  return res.data;
}

export async function createAdminCategory(label: string): Promise<{
  success: boolean;
  created: boolean;
  category: { id: string; slug: string; label: string; display_order: number };
}> {
  const res = await apiClient.post<{
    success: boolean;
    created: boolean;
    category: { id: string; slug: string; label: string; display_order: number };
  }>("/admin/categories/", { label });
  return res.data;
}
