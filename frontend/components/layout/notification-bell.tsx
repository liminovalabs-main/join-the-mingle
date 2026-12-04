"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/api/notifications";
import { AppNotification } from "@/types/notification";

export function NotificationBell() {
  const pathname = usePathname();
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [items, setItems] = React.useState<AppNotification[]>([]);

  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const loadNotifications = React.useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const data = await getNotifications();
      setUnreadCount(data.unread_count || 0);
      setItems(data.notifications || []);
    } catch {
      // non-fatal header poll
    }
  }, [isAuthenticated]);

  React.useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    getNotifications()
      .then((data) => {
        if (cancelled) return;
        setUnreadCount(data.unread_count || 0);
        setItems(data.notifications || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  if (!isAuthenticated) return null;

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Notifications"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) loadNotifications();
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-full border border-brand-ivory/15 text-brand-ivory/80 hover:border-brand-ivory/40 hover:text-brand-ivory transition-colors"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            aria-label={`${unreadCount} unread notifications`}
            className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-coral px-1 text-[10px] font-bold text-white"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-brand-stone/30 bg-white p-3 text-brand-ink shadow-xl z-50">
          <div className="mb-2 flex items-center justify-between border-b border-brand-stone/20 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-navy">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-blue hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No notifications yet.
            </p>
          ) : (
            <ul className="max-h-80 space-y-1.5 overflow-y-auto">
              {items.slice(0, 10).map((item) => (
                <li
                  key={item.id}
                  className={`rounded-xl p-2.5 text-xs transition-colors ${
                    item.is_read ? "bg-transparent" : "bg-brand-ivory"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={item.action_url || "/my-mingler"}
                      onClick={() => {
                        if (!item.is_read) handleMarkRead(item.id);
                        setOpen(false);
                      }}
                      className="flex-1"
                    >
                      <p className="font-semibold text-brand-navy">{item.title}</p>
                      <p className="mt-0.5 text-muted-foreground line-clamp-2">{item.message}</p>
                    </Link>
                    {!item.is_read && (
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-coral" />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
