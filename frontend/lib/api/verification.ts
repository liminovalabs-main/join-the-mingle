/**
 * Stripe Identity and Twilio Verify SMS verification API client.
 */
import { apiClient } from "./client";
import { IdentityStatus } from "@/types/auth";

export interface IdentitySessionResponse {
  success: boolean;
  already_verified: boolean;
  identity_status: IdentityStatus;
  session_id: string;
  url: string | null;
  checkout_draft_id: string | null;
}

export interface IdentityStatusResponse {
  success: boolean;
  identity_status: IdentityStatus;
  is_age_verified: boolean;
  dob_mismatch_count: number;
  name_discrepancy_flagged: boolean;
  name_discrepancy_note: string;
  identity_verified_at: string | null;
  checkout_draft: Record<string, unknown> | null;
}

export interface SendSmsOtpPayload {
  mobile_number: string;
  mingle_id?: string;
  invite_token?: string;
  places?: number;
}

export interface SendSmsOtpResponse {
  success: boolean;
  already_verified: boolean;
  sent?: boolean;
  mobile_number: string;
  cooldown_seconds: number;
}

export interface VerifySmsOtpResponse {
  success: boolean;
  verified: boolean;
  mobile_number: string;
  mobile_verified_at: string;
  sms_verification_token: string;
}

export async function createIdentitySession(
  checkoutDraft?: Record<string, unknown>,
  returnUrl?: string
): Promise<IdentitySessionResponse> {
  const res = await apiClient.post<IdentitySessionResponse>(
    "/profiles/verification/identity/session/",
    {
      ...(checkoutDraft ? { checkout_draft: checkoutDraft } : {}),
      ...(returnUrl ? { return_url: returnUrl } : {}),
    }
  );
  return res.data;
}

export async function getIdentityStatus(
  draftId?: string | null
): Promise<IdentityStatusResponse> {
  const query = draftId ? `?draft=${encodeURIComponent(draftId)}` : "";
  const res = await apiClient.get<IdentityStatusResponse>(
    `/profiles/verification/identity/status/${query}`
  );
  return res.data;
}

export async function sendSmsOtp(
  payload: SendSmsOtpPayload
): Promise<SendSmsOtpResponse> {
  const res = await apiClient.post<SendSmsOtpResponse>(
    "/profiles/verification/sms/send/",
    payload
  );
  return res.data;
}

export async function verifySmsOtp(
  mobileNumber: string,
  code: string
): Promise<VerifySmsOtpResponse> {
  const res = await apiClient.post<VerifySmsOtpResponse>(
    "/profiles/verification/sms/verify/",
    { mobile_number: mobileNumber, code }
  );
  return res.data;
}
