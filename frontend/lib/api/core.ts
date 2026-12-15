/**
 * Public core enquiries API client (/partner and /faq support forms).
 */
import { apiClient } from "./client";

export interface PartnerEnquiryPayload {
  venue_name: string;
  contact_name: string;
  email: string;
  message: string;
  website?: string; // honeypot
}

export interface FeedbackSupportPayload {
  name?: string;
  email: string;
  subject?: string;
  message: string;
  website?: string; // honeypot
}

export async function submitPartnerEnquiry(
  payload: PartnerEnquiryPayload
): Promise<{ success: boolean; status: string; venue_name: string }> {
  const res = await apiClient.post<{ success: boolean; status: string; venue_name: string }>(
    "/core/partner-enquiry/",
    payload
  );
  return res.data;
}

export interface PlatformCategoryOption {
  slug: string;
  label: string;
}

export interface PlatformConfigResponse {
  success: boolean;
  require_identity_verification: boolean;
  require_sms_verification: boolean;
  booking_fee: string;
  categories: PlatformCategoryOption[];
  areas: string[];
}

export async function getPlatformConfig(): Promise<PlatformConfigResponse> {
  const res = await apiClient.get<PlatformConfigResponse>("/core/platform-config/");
  return res.data;
}

export async function submitFeedbackSupport(
  payload: FeedbackSupportPayload
): Promise<{ success: boolean; status: string }> {
  const res = await apiClient.post<{ success: boolean; status: string }>(
    "/core/feedback-support/",
    payload
  );
  return res.data;
}
