import { PublicProfile } from "./auth";

export type ExperienceType =
  | "cultural"
  | "games"
  | "cooking"
  | "wine_tasting"
  | "wellness"
  | "physical_activities"
  | "cocktails"
  | "dinner"
  | "brunch"
  | "other"
  | (string & {});

export interface MingleVenueSummary {
  id: string;
  name: string;
  slug: string;
  category: string;
  area: string;
  address: string;
  postcode: string;
}

export interface Mingle {
  id: string;
  title: string;
  description: string;
  experience_type: ExperienceType;
  experience_type_display: string;
  event_date: string; // YYYY-MM-DD
  start_time?: string; // HH:MM:SS (omitted in Public tier)
  duration_minutes: number;
  approximate_area?: string;
  ticket_price: string;
  booking_fee_enabled?: boolean;
  booking_fee_per_place?: string;
  total_price?: string;
  is_curated?: boolean;
  referral_earn_enabled?: boolean;
  referral_redeem_enabled?: boolean;
  capacity: number;
  hero_image: string | null;
  status: "draft" | "submitted" | "changes_requested" | "approved" | "published" | "completed" | "cancelled";
  venue?: MingleVenueSummary; // omitted in Public tier
  spots_remaining: number;
  is_sold_out: boolean;
  confirmed_attendees_count: number;
  held_count?: number;
  preview_attendees?: PublicProfile[];
  user_waitlisted?: boolean;
  age_min?: number;
  age_max?: number;
  intent_tags?: string[];
  gender_target?: Record<string, number> | null;
  curator_notes?: string;
  cancellation_cutoff_hours?: number;
  arrival_instructions?: string;
  meeting_point?: string;
  contact_name?: string;
  contact_phone?: string;
  created_at: string;
  updated_at?: string;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface MingleFilterParams {
  experience_type?: string;
  area?: string;
  date_from?: string;
  date_to?: string;
  price_max?: number;
  search?: string;
  ordering?: string;
  page?: number;
  page_size?: number;
  upcoming_only?: boolean;
  include_past?: boolean;
  is_curated?: boolean;
  venue?: string;
}

export interface MingleAttendeesResponse {
  success: boolean;
  mingle_id: string;
  mingle_title: string;
  attendees_count: number;
  attendees: PublicProfile[];
}
