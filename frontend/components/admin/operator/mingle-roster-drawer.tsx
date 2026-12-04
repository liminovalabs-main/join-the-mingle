"use client";

import * as React from "react";
import {
  Clock,
  Loader2,
  RotateCcw,
  UserCheck,
  UserX,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AdminBookingItem, AdminMingleRosterResponse } from "@/types/admin";
import {
  extendBookingHold,
  getAdminMingleRoster,
  overrideBookingRefund,
  toggleBookingNoShow,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import { Button } from "@/components/ui/button";

interface MingleRosterDrawerProps {
  mingleId: string | null;
  onClose: () => void;
  onMutated: () => void;
}

export function MingleRosterDrawer({
  mingleId,
  onClose,
  onMutated,
}: MingleRosterDrawerProps) {
  const [roster, setRoster] = React.useState<AdminMingleRosterResponse | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [auditReason, setAuditReason] = React.useState("");

  const loadRoster = React.useCallback(async () => {
    if (!mingleId) return;
    setLoading(true);
    try {
      const res = await getAdminMingleRoster(mingleId);
      setRoster(res);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [mingleId]);

  React.useEffect(() => {
    if (mingleId) {
      setAuditReason("");
      loadRoster();
    } else {
      setRoster(null);
    }
  }, [mingleId, loadRoster]);

  if (!mingleId) return null;

  const handleToggleNoShow = async (booking: AdminBookingItem) => {
    const nextFlag = !booking.is_known_no_show;
    const reason =
      auditReason.trim() ||
      (nextFlag ? "Confirmed did not attend by venue host" : "No-show flag cleared after review");
    setBusyId(booking.id);
    try {
      await toggleBookingNoShow(booking.id, nextFlag, reason);
      toast.success(
        nextFlag
          ? `Marked ${booking.display_name || booking.email} as Known No-Show (referral rewards reconciled)`
          : `Cleared Known No-Show flag for ${booking.display_name || booking.email}`
      );
      await loadRoster();
      onMutated();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleExtendHold = async (booking: AdminBookingItem) => {
    setBusyId(booking.id);
    try {
      await extendBookingHold(
        booking.id,
        24,
        auditReason.trim() || "Founder operator extended 24h invitation hold"
      );
      toast.success(`Extended 24h hold for ${booking.invited_email || booking.email}`);
      await loadRoster();
      onMutated();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleExceptionRefund = async (booking: AdminBookingItem) => {
    const reason = auditReason.trim();
    if (!reason) {
      toast.error("Please enter an audit reason above before issuing a manual exception refund.");
      return;
    }
    setBusyId(booking.id);
    try {
      await overrideBookingRefund(booking.id, reason);
      toast.success(`Manual exception refund recorded for ${booking.display_name || booking.email}`);
      await loadRoster();
      onMutated();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-brand-navy/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Mingle Roster & Known No-Show Corrections"
    >
      <div className="w-full max-w-3xl bg-[#FBF8F3] h-full flex flex-col shadow-2xl border-l border-brand-navy/15 text-left">
        <div className="bg-brand-navy text-brand-ivory px-6 py-4 flex items-center justify-between shrink-0">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-brand-coral">
              Roster, Holds &amp; Audited Known No-Shows (Addendum §§1, 5)
            </p>
            <h2 className="font-heading text-lg font-extrabold">
              {roster?.mingle.title || "Loading Mingle Roster…"}
            </h2>
            {roster && (
              <p className="text-[11px] text-brand-ivory/70">
                {roster.mingle.event_date} &bull; Status: {roster.mingle.status.toUpperCase()} &bull;
                Capacity: {roster.mingle.capacity}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close roster drawer"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Shared Audit Reason Box */}
          <div className="rounded-2xl bg-white border border-brand-navy/10 p-4 space-y-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-navy">
                Operator Audit Reason (Recorded in Immutable Admin Audit Log)
              </span>
              <input
                value={auditReason}
                onChange={(e) => setAuditReason(e.target.value)}
                placeholder="e.g. Venue host confirmed guest did not attend / Medical exception refund approved"
                className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
              />
            </label>
          </div>

          {loading || !roster ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
            </div>
          ) : (
            <>
              {/* Bookings Roster */}
              <div className="rounded-2xl bg-white border border-brand-navy/10 overflow-hidden">
                <div className="px-4 py-3 border-b border-brand-navy/10 bg-[#FBF8F3] flex items-center justify-between">
                  <span className="text-xs font-bold text-brand-navy inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-brand-coral" />
                    Bookings &amp; Holds ({roster.bookings.length})
                  </span>
                </div>
                {roster.bookings.length === 0 ? (
                  <p className="p-6 text-center text-xs text-muted-foreground">
                    No bookings or holds recorded for this experience yet.
                  </p>
                ) : (
                  <div className="divide-y divide-brand-stone/20">
                    {roster.bookings.map((b) => {
                      const isSettled =
                        b.status === "confirmed" || b.status === "paid" || b.status === "completed";
                      const isHold =
                        b.status === "pending" ||
                        b.status === "pending_guest_verification" ||
                        b.status === "checkout_pending" ||
                        b.status === "provisional_hold";
                      return (
                        <div
                          key={b.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-brand-navy">
                                {b.display_name || b.invited_email || b.email}
                              </span>
                              <span className="rounded-full bg-brand-navy/10 px-2 py-0.5 text-[10px] font-bold uppercase text-brand-navy">
                                {b.status}
                              </span>
                              {b.is_known_no_show && (
                                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-700">
                                  Known No-Show
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {b.email || b.invited_email} &bull; {b.places_booked} seat(s) &bull; £
                              {b.total_amount}
                            </p>
                            {b.no_show_reason && (
                              <p className="text-[11px] text-rose-700">
                                No-show note: {b.no_show_reason}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            {isSettled && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyId === b.id}
                                onClick={() => handleToggleNoShow(b)}
                                className={`h-8 rounded-lg text-[11px] font-bold ${
                                  b.is_known_no_show
                                    ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                    : "border-rose-300 text-rose-700 hover:bg-rose-50"
                                }`}
                              >
                                {b.is_known_no_show ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5 mr-1" />
                                    Clear No-Show
                                  </>
                                ) : (
                                  <>
                                    <UserX className="w-3.5 h-3.5 mr-1" />
                                    Mark No-Show
                                  </>
                                )}
                              </Button>
                            )}

                            {isHold && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyId === b.id}
                                onClick={() => handleExtendHold(b)}
                                className="h-8 rounded-lg text-[11px] font-bold border-amber-300 text-amber-800 hover:bg-amber-50"
                              >
                                <Clock className="w-3.5 h-3.5 mr-1" />
                                +24h Hold
                              </Button>
                            )}

                            {isSettled && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyId === b.id}
                                onClick={() => handleExceptionRefund(b)}
                                className="h-8 rounded-lg text-[11px] font-bold border-brand-navy/20 text-brand-navy hover:border-brand-coral hover:text-brand-coral"
                              >
                                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                                Exception Refund
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Waitlist */}
              <div className="rounded-2xl bg-white border border-brand-navy/10 overflow-hidden">
                <div className="px-4 py-3 border-b border-brand-navy/10 bg-[#FBF8F3]">
                  <span className="text-xs font-bold text-brand-navy">
                    Waitlist Queue ({roster.waitlist.length})
                  </span>
                </div>
                {roster.waitlist.length === 0 ? (
                  <p className="p-5 text-center text-xs text-muted-foreground">
                    No members currently on the waitlist.
                  </p>
                ) : (
                  <div className="divide-y divide-brand-stone/20">
                    {roster.waitlist.map((w) => (
                      <div
                        key={w.id}
                        className="px-4 py-3 flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-bold text-brand-navy">{w.display_name}</span>
                          <span className="text-muted-foreground ml-2">{w.email}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                          {w.notified_at ? "Notified" : "Waiting"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
