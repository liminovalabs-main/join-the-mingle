import { ExperienceType } from "./mingle";

/**
 * Type definitions for Founder Admin Curation Queues, Operator Controls,
 * Moderation, Targeted SMS, Platform Settings, and Read-Only Analytics.
 */

export interface VenueApprovalItem {
  id: string;
  name: string;
  slug: string;
  category: string;
  area: string;
  address: string;
  postcode: string;
  description: string;
  hero_image: string | null;
  status: "pending" | "approved" | "rejected";
  commission_rate: string | number;
  manager_email: string;
  manager_name: string;
  created_at: string;
}

export interface MingleApprovalItem {
  id: string;
  venue: string; // Venue UUID
  venue_name: string;
  venue_area: string;
  title: string;
  description: string;
  experience_type: ExperienceType;
  event_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM:SS
  duration_minutes: number;
  ticket_price: string;
  capacity: number;
  age_min: number;
  age_max: number;
  hero_image: string | null;
  status: "draft" | "submitted" | "changes_requested" | "approved" | "published" | "completed" | "cancelled";
  curator_notes?: string;
  created_at: string;
  updated_at?: string;
}

export interface PlatformSettingAudit {
  id: string;
  key: string;
  value: unknown;
  notes: string;
  updated_by_email: string | null;
  created_at: string;
  updated_at?: string;
}

export interface PlatformSettingsMap {
  commission_rate: number;
  booking_fee: string;
  vat_registered: boolean;
  vat_rate: string;
  vat_model: string;
  require_identity_verification?: boolean;
  require_sms_verification?: boolean;
  stripe_identity_unit_fee?: string;
}

export interface CommissionSettingsResponse {
  success: boolean;
  commission_rate: number;
  history: PlatformSettingAudit[];
  settings?: PlatformSettingsMap;
}

export interface VenueRegistrationInput {
  name: string;
  category: string;
  area: string;
  address: string;
  postcode: string;
  description: string;
  hero_image?: File | null;
}

export interface VenueUpdateInput {
  name?: string;
  category?: string;
  area?: string;
  address?: string;
  postcode?: string;
  description?: string;
  hero_image?: File | null;
}

export interface VenueOpeningHourInput {
  day_of_week: number; // 0=Monday, 6=Sunday
  open_time: string | null; // HH:MM:SS or HH:MM
  close_time: string | null; // HH:MM:SS or HH:MM
  is_closed: boolean;
}

export interface MingleProposalInput {
  venue_id: string;
  title: string;
  description: string;
  experience_type: ExperienceType;
  event_date: string; // YYYY-MM-DD
  start_time: string; // HH:MM:SS
  duration_minutes: number;
  ticket_price: number | string;
  capacity: number;
  age_min: number;
  age_max: number;
  hero_image?: File | null;
}

export interface AdminMingleOperatorItem {
  id: string;
  venue: string;
  venue_name: string;
  title: string;
  description: string;
  experience_type: ExperienceType;
  event_date: string;
  start_time: string;
  duration_minutes: number;
  ticket_price: string;
  capacity: number;
  age_min: number;
  age_max: number;
  hero_image?: string | null;
  status: string;
  is_curated: boolean;
  curated_margin_type?: "percent" | "fixed";
  curated_margin_value?: string | number | null;
  booking_fee_enabled: boolean;
  referral_earn_enabled: boolean;
  referral_redeem_enabled: boolean;
  gender_target?: Record<string, number> | null;
  gender_tolerance?: number | null;
  intent_tags?: string[];
  min_attendance?: number;
  decision_deadline?: string | null;
  host_attending: boolean;
  host_user?: string | null;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  arrival_instructions?: string;
  meeting_point?: string;
  curator_notes?: string;
  cancellation_cutoff_hours?: number;
  created_at: string;
  updated_at: string;
}

export interface AdminSMSBroadcastItem {
  id: string;
  recipient_scope: "confirmed" | "confirmed_and_held";
  message: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  created_at: string;
}

export interface NotificationDeliveryLogItem {
  id: string;
  comm_type: string;
  channel: "email" | "sms";
  provider_message_id: string;
  status: string;
  error_message: string;
  recipient_name: string;
  created_at: string;
  updated_at: string;
}

export interface AdminUserSummary {
  id: string;
  profile_id?: string | null;
  email: string;
  account_status: "active" | "suspended" | "blocked" | "removed";
  account_status_reason: string;
  suspended_until?: string | null;
  is_permanent_suspension?: boolean;
  display_name: string;
  identity_status: string;
  mobile_verified?: boolean;
  referral_code?: string | null;
  bookings_count?: number;
  created_at: string;
}

export interface IdentityReviewItem {
  id: string;
  user_id: string;
  email: string;
  display_name: string;
  legal_first_name: string;
  legal_last_name: string;
  date_of_birth: string | null;
  identity_status: string;
  dob_mismatch_count: number;
  name_discrepancy_flagged: boolean;
  name_discrepancy_note: string;
}

export interface AnalyticsWaterfallStep {
  step: string;
  amount: number;
  kind: "gross" | "deduction" | "revenue" | "subtotal" | "net";
}

export interface AnalyticsFinancials {
  gross_ticket_value: string;
  fee_revenue: string;
  referral_discount_cost: string;
  venue_commission: string;
  venue_payout_owed: string;
  platform_gross_revenue: string;
  stripe_processing_fees?: string;
  stripe_identity_fees?: string;
  stripe_identity_checks_count?: number;
  stripe_identity_unit_fee?: string;
  stripe_fees: string;
  output_vat: string;
  net_contribution: string;
  waterfall_steps?: AnalyticsWaterfallStep[];
}

export interface AnalyticsReferralSummary {
  issued_count: number;
  available_count: number;
  reserved_count: number;
  redeemed_count: number;
  expired_count: number;
  expiring_30d_count: number;
  expiring_7d_count: number;
  realised_discount_cost: string;
}

export interface AnalyticsTrendPoint {
  date: string;
  label: string;
  gross_ticket_value: number;
  platform_gross_revenue: number;
  net_contribution: number;
  bookings_count: number;
}

export interface AnalyticsCategoryItem {
  category: string;
  confirmed_places: number;
  gross_ticket_value: number;
  net_contribution: number;
}

export interface AnalyticsOverview {
  active_members: number;
  verified_members: number;
  completed_mingles: number;
  published_mingles?: number;
  presumed_attendees: number;
  known_no_show_count?: number;
  average_group_size: number;
  confirmed_place_average?: number;
  seat_mix?: {
    confirmed_places: number;
    active_holds: number;
    waitlist_count: number;
  };
  trend_series?: AnalyticsTrendPoint[];
  category_breakdown?: AnalyticsCategoryItem[];
  financials: AnalyticsFinancials;
  referrals: AnalyticsReferralSummary;
}

export interface AnalyticsMingleRow {
  mingle_id: string;
  title: string;
  experience_type?: string;
  status: string;
  event_date: string;
  venue_id?: string;
  venue_name: string;
  capacity: number;
  min_attendance?: number;
  decision_deadline?: string | null;
  is_at_risk?: boolean;
  occupancy_pct?: number;
  held_pct?: number;
  booking_records: number;
  unique_people: number;
  confirmed_places: number;
  presumed_attendees?: number;
  known_no_show_count?: number;
  active_holds: number;
  waitlist_count: number;
  avg_experience_rating?: number | null;
  avg_venue_rating?: number | null;
  financials: AnalyticsFinancials;
}

export interface AnalyticsPipelineWindow {
  horizon: string;
  days: number;
  mingles_count: number;
  total_capacity: number;
  confirmed_places: number;
  active_holds: number;
  open_places: number;
  waitlist_count: number;
}

export interface AnalyticsAtRiskMingle {
  mingle_id: string;
  title: string;
  venue_name: string;
  event_date: string;
  confirmed_places: number;
  active_holds: number;
  min_attendance: number;
  capacity: number;
  decision_deadline: string | null;
}

export interface AnalyticsPipeline {
  pending_admin_identity_reviews: number;
  name_discrepancy_flags: number;
  open_safety_reports: number;
  suspended_users: number;
  blocked_users: number;
  windows?: AnalyticsPipelineWindow[];
  at_risk_mingles?: AnalyticsAtRiskMingle[];
}

export interface AnalyticsFilterParams {
  days?: string;
  venue_id?: string;
  experience_type?: string;
}

export interface AnalyticsCohortsData {
  unique_presumed_attendees: number;
  first_time_attendees: number;
  returning_attendees: number;
  repeat_attendance_rate_pct: number;
  mutual_connections_count: number;
  avg_experience_rating: number | null;
  avg_venue_rating: number | null;
  feedback_count: number;
  attendance_buckets: Array<{ bucket: string; members: number }>;
}

export interface AnalyticsVenueRankingRow {
  venue_id: string;
  venue_name: string;
  area: string;
  status: string;
  commission_rate: number;
  completed_mingles: number;
  upcoming_mingles: number;
  presumed_attendees: number;
  confirmed_seats: number;
  gross_ticket_value: string;
  venue_commission: string;
  venue_payout_owed: string;
  avg_venue_rating: number | null;
  rating_count: number;
}

export interface AnalyticsCohortsResponse {
  success: boolean;
  cohorts: AnalyticsCohortsData;
  venue_rankings: AnalyticsVenueRankingRow[];
}

export interface AdminActionCenterCounts {
  at_risk_mingles: number;
  pending_venues: number;
  pending_mingle_proposals: number;
  pending_identity_reviews: number;
  open_safety_reports: number;
  new_partner_enquiries: number;
  open_support_enquiries: number;
  active_24h_holds: number;
}

export interface AdminBookingItem {
  id: string;
  mingle_id?: string;
  mingle_title?: string;
  mingle_date?: string;
  mingle_status?: string;
  venue_name?: string;
  status: string;
  settlement_mode: string;
  places_booked: number;
  unit_price: string;
  booking_fee: string;
  discount_amount: string;
  total_amount: string;
  profile_id: string | null;
  display_name: string;
  email: string;
  invited_email: string;
  parent_booking_id: string | null;
  hold_expires_at: string | null;
  captured_at: string | null;
  is_known_no_show: boolean;
  no_show_reason: string;
  no_show_marked_by?: string | null;
  no_show_marked_at?: string | null;
  payment_status?: string | null;
  amount_refunded?: string;
  created_at: string;
}

export interface AdminWaitlistEntry {
  id: string;
  profile_id: string;
  display_name: string;
  email: string;
  notified_at: string | null;
  created_at: string;
}

export interface AdminMingleRosterResponse {
  success: boolean;
  mingle: {
    id: string;
    title: string;
    status: string;
    event_date: string;
    capacity: number;
    min_attendance: number | null;
  };
  bookings: AdminBookingItem[];
  waitlist: AdminWaitlistEntry[];
}

export interface AdminBookingsSummary {
  total_records: number;
  unique_people: number;
  confirmed_places: number;
  active_holds: number;
  known_no_shows: number;
  refunded_count: number;
  waitlist_total: number;
}

export interface AdminVenueItem {
  id: string;
  name: string;
  slug: string;
  category: string;
  area: string;
  address: string;
  postcode: string;
  description: string;
  hero_image: string | null;
  status: "pending" | "approved" | "rejected";
  commission_rate: number;
  mingles_count: number;
  created_at: string;
}

export interface AdminPartnerEnquiryItem {
  id: string;
  venue_name: string;
  contact_name: string;
  email: string;
  phone: string;
  area: string;
  website_link: string;
  message: string;
  status: "new" | "contacted" | "onboarded" | "archived";
  admin_notes: string;
  created_at: string;
}

export interface AdminSafetyReportItem {
  id: string;
  reporter_name: string;
  reporter_email: string;
  reported_user_id: string;
  reported_profile_id: string;
  reported_name: string;
  reported_email: string;
  reported_account_status: string;
  mingle_title: string | null;
  reason: string;
  details: string;
  status: "open" | "under_review" | "resolved";
  admin_notes: string;
  resolved_by: string | null;
  created_at: string;
}

export interface AdminSupportEnquiryItem {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: "open" | "resolved";
  admin_notes: string;
  created_at: string;
}

export interface AdminFeedbackItem {
  id: string;
  author_name: string;
  mingle_title: string;
  venue_name: string;
  overall_rating: number;
  venue_rating: number | null;
  comment: string;
  created_at: string;
}

export interface AdminGlobalCommsLogItem {
  id: string;
  comm_type: string;
  channel: "email" | "sms";
  status: string;
  recipient_email: string | null;
  recipient_name: string | null;
  mingle_title: string | null;
  error_message: string;
  created_at: string;
}

export interface AdminAuditLogItem {
  id: string;
  actor_email: string;
  action_type: string;
  target_type: string;
  target_id: string;
  target_label: string;
  reason: string;
  metadata: Record<string, unknown>;
  created_at: string;
}
