"use client";

import * as React from "react";
import Link from "next/link";
import { MessageSquare, X } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { getMyBookings } from "@/lib/api/bookings";
import { Booking } from "@/types/booking";

export function PendingFeedbackBanner() {
  const { isAuthenticated } = useAuth();
  const [pendingMingle, setPendingMingle] = React.useState<{
    id: string;
    title: string;
  } | null>(null);
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await getMyBookings({ status: "confirmed", page_size: 10 });
        if (cancelled) return;
        const nowMs = Date.now();
        const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
        const recentCompleted = (res.results || []).find((b: Booking) => {
          if (!b.captured_at || b.mingle?.status !== "completed") return false;
          const eventMs = new Date(b.mingle.event_date).getTime();
          return nowMs - eventMs >= 0 && nowMs - eventMs <= thirtyDaysMs;
        });
        if (recentCompleted?.mingle) {
          setPendingMingle({
            id: recentCompleted.mingle.id,
            title: recentCompleted.mingle.title,
          });
        }
      } catch {
        // non-fatal banner check
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  if (!isAuthenticated || !pendingMingle || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      className="bg-brand-blue px-4 py-2.5 text-white text-xs sm:text-sm"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 shrink-0" />
          <span>
            How was <strong>{pendingMingle.title}</strong>? Share your feedback &amp; connect with
            attendees.
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href={`/after-mingle/${pendingMingle.id}`}
            className="rounded-full bg-white px-3.5 py-1 text-xs font-bold text-brand-navy hover:bg-brand-ivory transition-colors"
          >
            Leave feedback
          </Link>
          <button
            type="button"
            aria-label="Dismiss feedback reminder"
            onClick={() => setDismissed(true)}
            className="text-white/75 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
