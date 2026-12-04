"use client";

import * as React from "react";
import Link from "next/link";
import { Heart, MessageSquare, Sparkles, X } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import {
  getPendingFeedbackPrompt,
  PendingFeedbackPrompt,
} from "@/lib/api/interactions";

export function PendingFeedbackBanner() {
  const { isAuthenticated } = useAuth();
  const [pending, setPending] = React.useState<PendingFeedbackPrompt | null>(null);
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    if (!isAuthenticated) {
      setPending(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await getPendingFeedbackPrompt();
        if (!cancelled && res.pending) {
          setPending(res.pending);
        }
      } catch {
        // non-fatal banner check
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  if (!isAuthenticated || !pending || dismissed) {
    return null;
  }

  const hasSelection = Boolean(pending.has_incoming_selection);

  return (
    <div
      role="status"
      className={`px-4 py-2.5 text-white text-xs sm:text-sm ${
        hasSelection
          ? "bg-gradient-to-r from-brand-coral via-[#E84D54] to-brand-navy"
          : "bg-brand-navy border-b border-brand-ivory/10"
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {hasSelection ? (
            <Heart className="h-4 w-4 shrink-0 fill-white text-white animate-pulse" />
          ) : (
            <MessageSquare className="h-4 w-4 shrink-0 text-brand-coral" />
          )}
          <span>
            {hasSelection ? (
              <>
                <strong>Someone wants to mingle with you again</strong> &mdash; find out who by
                reviewing <strong>{pending.mingle_title}</strong>!
              </>
            ) : (
              <>
                <strong>Rate your mingle:</strong> How was <strong>{pending.mingle_title}</strong>?
                Share your feedback &amp; connect with Minglers you met.
              </>
            )}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href={`/after-mingle/${pending.mingle_id}`}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1 text-xs font-bold text-brand-navy hover:bg-brand-ivory transition-colors shadow-xs"
          >
            {hasSelection && <Sparkles className="w-3 h-3 text-brand-coral" />}
            {hasSelection ? "Review your mingle" : "Rate your mingle"}
          </Link>
          <button
            type="button"
            aria-label="Dismiss feedback reminder"
            onClick={() => setDismissed(true)}
            className="text-white/75 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
