import { Mingle } from "./mingle";

export type BookingStatus =
  | "checkout_pending"
  | "provisional_hold"
  | "pending"
  | "pending_guest_verification"
  | "confirmed"
  | "cancelled"
  | "refunded";

export type SettlementMode =
  | "standard"
  | "unified_primary"
  | "unified_child"
  | "split_host"
  | "split_invitee";

export interface ChildBookingSummary {
  id: string;
  settlement_mode: SettlementMode;
  status: BookingStatus;
  invited_email: string;
  guest_display_name: string;
  invite_token: string;
  hold_expires_at: string | null;
  captured_at: string | null;
}

export interface Booking {
  id: string;
  mingle: Mingle;
  settlement_mode?: SettlementMode;
  places_booked: number;
  unit_price: string;
  discount_amount?: string;
  booking_fee?: string;
  total_amount: string;
  status: BookingStatus;
  status_display: string;
  captured_at?: string | null;
  is_forfeited?: boolean;
  hold_expires_at?: string | null;
  invite_token?: string;
  invited_email?: string;
  guest_display_name?: string;
  child_bookings?: ChildBookingSummary[];
  created_at: string;
  updated_at: string;
}

export interface GroupCheckoutPayload {
  mingle_id: string;
  places: number;
  guest_emails?: string[];
  guest_profile_ids?: string[];
  booking_mode?: "unified" | "split";
  terms_accepted_at?: string;
  terms_version?: string;
  sms_verification_token?: string;
}

export interface GroupCheckoutResponse {
  success: boolean;
  booking: Booking;
  session_id: string;
  checkout_url: string;
}

export interface InvitationPreviewResponse {
  success: boolean;
  invitation: Booking;
  host_display_name: string;
}

export interface AcceptInvitationPayload {
  terms_accepted_at?: string;
  terms_version?: string;
  sms_verification_token?: string;
}

export interface AcceptInvitationResponse {
  success: boolean;
  status: BookingStatus;
  checkout_url: string | null;
  booking: Booking;
}

export interface CreateBookingPayload {
  mingle_id: string;
  places_booked: number;
}

export interface CreateBookingResponse {
  success: boolean;
  message: string;
  booking: Booking;
}

export interface CheckoutSessionPayload {
  booking_id?: string;
  success_url?: string;
  cancel_url?: string;
}

export interface CheckoutSessionResponse {
  success: boolean;
  session_id: string;
  checkout_url: string;
}

export interface CancelBookingPayload {
  reason?: string;
}

export interface CancelBookingResponse {
  success: boolean;
  message: string;
  booking: Booking;
}

export interface MyBookingsFilterParams {
  status?: BookingStatus;
  page?: number;
  page_size?: number;
}

export interface PaginatedBookingsResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: Booking[];
}
