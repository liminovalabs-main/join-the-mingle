/**
 * In-app notifications API client.
 */
import { apiClient } from "./client";
import { AppNotification, NotificationsResponse } from "@/types/notification";

export async function getNotifications(): Promise<NotificationsResponse> {
  const res = await apiClient.get<NotificationsResponse>("/notifications/");
  return res.data;
}

export async function markNotificationRead(
  notificationId: string
): Promise<{ success: boolean; notification: AppNotification }> {
  const res = await apiClient.post<{ success: boolean; notification: AppNotification }>(
    `/notifications/${notificationId}/read/`
  );
  return res.data;
}

export async function markAllNotificationsRead(): Promise<{
  success: boolean;
  updated: number;
}> {
  const res = await apiClient.post<{ success: boolean; updated: number }>(
    "/notifications/read-all/"
  );
  return res.data;
}
