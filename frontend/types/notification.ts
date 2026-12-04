/**
 * In-app notification type definitions.
 */

export type NotificationType =
  | "invite_received"
  | "invite_accepted"
  | "invite_expired"
  | "friend_request"
  | "friend_accepted"
  | "mutual_match"
  | "waitlist_available"
  | "friend_booked"
  | "event_updated"
  | "event_cancelled"
  | "feedback_prompt"
  | "payment_failed"
  | "referral_earned"
  | "referral_expiring";

export interface AppNotification {
  id: string;
  notification_type: NotificationType;
  title: string;
  message: string;
  action_url: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationsResponse {
  success: boolean;
  unread_count: number;
  notifications: AppNotification[];
}
