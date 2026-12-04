"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  MapPin,
  Share2,
  Sparkles,
  Ticket,
  Users,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ReferralRewardsCard } from "@/components/profile/referral-rewards-card";
import { getMyBookings, cancelBooking, downloadCalendarInvite } from "@/lib/api/bookings";
import { extractErrorMessage } from "@/lib/api/client";
import { getMingleImageUrl } from "@/lib/constants/images";
import { Booking } from "@/types/booking";

function formatDate(dateStr?: string): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

export function MemberBookingsTab({ showRewardsPanel = false }: { showRewardsPanel?: boolean }) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancellingBooking, setCancellingBooking] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadBookings = async () => {
    try {
      const data = await getMyBookings({ page_size: 50 });
      setBookings(data.results || []);
    } catch {
      setBookings([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBookings();
  }, []);

  const handleDownloadCalendar = async (b: Booking) => {
    setDownloadingId(b.id);
    try {
      await downloadCalendarInvite(b.id, `mingle-${b.mingle.id.slice(0, 8)}.ics`);
      toast.success("Calendar invitation downloaded!");
    } catch {
      toast.error("Could not download calendar invite. Please try again.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCopyInviteLink = (inviteToken: string, guestLabel: string) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/invite/${inviteToken}`;
    navigator.clipboard?.writeText(url);
    toast.success(`Copied 24h invitation link for ${guestLabel}!`);
  };

  const handleWhatsAppInvite = (inviteToken: string, mingleTitle: string, isSplit: boolean) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/invite/${inviteToken}`;
    const msg = isSplit
      ? `Hey! I held a spot for us at "${mingleTitle}" on mingler. Claim & pay your seat within 24h here: ${url}`
      : `Hey! I booked our spots for "${mingleTitle}" on mingler. Confirm your held seat within 24h here: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
  };

  const handleConfirmCancel = async () => {
    if (!cancellingBooking) return;
    setIsSubmittingCancel(true);
    try {
      await cancelBooking(cancellingBooking.id, cancelReason);
      toast.success("Reservation cancelled. Reserved capacity has been released.");
      setCancellingBooking(null);
      setCancelReason("");
      await loadBookings();
    } catch (err) {
      const msg = extractErrorMessage(err);
      toast.error(msg || "Could not cancel booking. Please try again.");
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center">
        <div className="w-10 h-10 border-4 border-brand-coral border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Loading your bookings…
        </p>
      </div>
    );
  }

  const now = new Date();
  const upcomingBookings = bookings
    .filter((b) => {
      if (b.status === "cancelled" || b.status === "refunded") return false;
      const eventTime = new Date(`${b.mingle.event_date}T${b.mingle.start_time || "00:00:00"}`);
      return eventTime >= now;
    })
    .sort((a, b) => a.mingle.event_date.localeCompare(b.mingle.event_date));

  const pastOrCancelledBookings = bookings.filter((b) => {
    if (b.status === "cancelled" || b.status === "refunded") return true;
    const eventTime = new Date(`${b.mingle.event_date}T${b.mingle.start_time || "00:00:00"}`);
    return eventTime < now;
  });

  return (
    <div className="space-y-10 text-left">
      {/* 1. Upcoming Experiences */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-heading text-xl sm:text-2xl font-bold text-brand-navy">
            Upcoming Experiences ({upcomingBookings.length})
          </h2>
          <Link href="/browse">
            <Button
              variant="outline"
              className="rounded-full border-border text-xs font-bold uppercase tracking-wider text-brand-navy hover:text-brand-coral"
            >
              Browse Mingles
            </Button>
          </Link>
        </div>

        {upcomingBookings.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border/80 bg-white p-10 text-center space-y-3">
            <Ticket className="w-10 h-10 text-brand-coral/60 mx-auto mb-2" />
            <h3 className="font-heading text-lg font-bold text-brand-navy">
              No Upcoming Reservations
            </h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              You haven&apos;t booked any upcoming mingles yet. Discover London pottery nights,
              wine tastings, and small-group experiences!
            </p>
            <div className="pt-2">
              <Link href="/browse">
                <Button
                  variant="coral"
                  className="rounded-full px-6 text-xs uppercase font-bold tracking-wider"
                >
                  Find Your Next Mingle
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {upcomingBookings.map((b) => {
              const children = b.child_bookings || [];
              return (
                <div
                  key={b.id}
                  className="rounded-3xl border border-border/70 bg-white p-5 sm:p-6 shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Ref: #{b.id.slice(0, 8).toUpperCase()}
                      </span>
                      <span
                        className={`rounded-full px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                          b.status === "confirmed"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-amber-50 text-amber-700 border border-amber-200"
                        }`}
                      >
                        {b.status_display || b.status}
                      </span>
                    </div>

                    <div className="flex gap-3.5 items-start">
                      <div className="relative w-20 h-20 rounded-2xl overflow-hidden bg-brand-stone/20 shrink-0">
                        <Image
                          src={getMingleImageUrl(b.mingle.hero_image, b.mingle.experience_type)}
                          alt={b.mingle.title}
                          fill
                          className="object-cover"
                          unoptimized
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/mingles/${b.mingle.id}`}
                          className="font-heading text-base sm:text-lg font-bold text-brand-navy hover:text-brand-coral transition-colors line-clamp-2"
                        >
                          {b.mingle.title}
                        </Link>
                        {b.mingle.venue && (
                          <p className="mt-1 text-xs text-muted-foreground truncate flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-brand-coral shrink-0" />
                            {b.mingle.venue.name}, {b.mingle.venue.area}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3.5 border-t border-border/50 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-brand-navy shrink-0" />
                        <span className="font-medium text-brand-navy">
                          {formatDate(b.mingle.event_date)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-brand-navy shrink-0" />
                        <span className="font-medium text-brand-navy">
                          {b.mingle.start_time?.slice(0, 5)}
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 text-xs text-muted-foreground flex justify-between items-center tabular-nums">
                      <span>
                        {b.places_booked} {b.places_booked === 1 ? "seat" : "seats"} booked
                      </span>
                      <span className="font-bold text-brand-navy text-sm">
                        £{parseFloat(b.total_amount).toFixed(2)}
                      </span>
                    </div>

                    {/* Group Guest Invitations & 1-Click Payment / Claim Links */}
                    {children.length > 0 && (
                      <div className="mt-4 rounded-2xl border border-brand-navy/10 bg-[#FBF8F3] p-3.5 space-y-2.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-brand-navy flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-brand-coral" />
                          Invited Guests ({children.length})
                        </p>
                        {children.map((child) => {
                          const isSplitChild = child.settlement_mode === "split_invitee";
                          const isConfirmed = child.status === "confirmed";
                          return (
                            <div
                              key={child.id}
                              className="rounded-xl bg-white border border-border/60 p-2.5 text-xs space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-brand-navy truncate">
                                  {child.guest_display_name || child.invited_email}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    isConfirmed
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-amber-50 text-amber-800"
                                  }`}
                                >
                                  {isConfirmed
                                    ? "Confirmed"
                                    : isSplitChild
                                    ? "Awaiting guest payment"
                                    : "24h hold"}
                                </span>
                              </div>
                              {!isConfirmed && child.invite_token && (
                                <div className="flex items-center gap-2 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyInviteLink(
                                        child.invite_token,
                                        child.guest_display_name || child.invited_email
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-[11px] font-semibold text-brand-navy hover:border-brand-coral cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3" /> Copy{" "}
                                    {isSplitChild ? "Payment" : "Claim"} Link
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleWhatsAppInvite(
                                        child.invite_token,
                                        b.mingle.title,
                                        isSplitChild
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                                  >
                                    <Share2 className="w-3 h-3" /> WhatsApp
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="mt-5 pt-4 border-t border-border/50 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleDownloadCalendar(b)}
                        disabled={downloadingId === b.id}
                        className="rounded-full px-4 py-1.5 h-8 text-[11px] font-bold uppercase tracking-wider text-brand-navy border-border hover:text-brand-coral"
                      >
                        <Download className="w-3.5 h-3.5 mr-1.5" />
                        {downloadingId === b.id ? "Saving…" : "Calendar (.ics)"}
                      </Button>

                      <Link href={`/mingles/${b.mingle.id}`}>
                        <Button
                          type="button"
                          variant="ghost"
                          className="rounded-full px-3 py-1.5 h-8 text-[11px] font-bold uppercase tracking-wider text-brand-navy"
                        >
                          See Who&rsquo;s Going
                        </Button>
                      </Link>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setCancellingBooking(b)}
                      className="rounded-full px-3 py-1.5 h-8 text-[11px] font-bold uppercase tracking-wider text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Referral Rewards & Easy Personal Invite Sharing (Brief §§10, 12) */}
      {showRewardsPanel && <ReferralRewardsCard />}

      {/* 2. Past & Cancelled Experiences */}
      {pastOrCancelledBookings.length > 0 && (
        <div className="pt-6 border-t border-border/60">
          <h2 className="font-heading text-lg sm:text-xl font-bold text-brand-navy mb-4">
            Past &amp; Cancelled History ({pastOrCancelledBookings.length})
          </h2>

          <div className="space-y-3">
            {pastOrCancelledBookings.map((b) => (
              <div
                key={b.id}
                className="rounded-2xl border border-border/60 bg-white/80 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-bold text-sm text-brand-navy">{b.mingle.title}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        b.status === "refunded"
                          ? "bg-purple-100 text-purple-800 border border-purple-200"
                          : b.status === "cancelled"
                          ? "bg-stone-200 text-stone-700"
                          : "bg-brand-stone/30 text-brand-navy"
                      }`}
                    >
                      {b.status === "refunded" ? "Refunded" : b.status_display || b.status}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground flex items-center gap-3 tabular-nums">
                    <span>{formatDate(b.mingle.event_date)}</span>
                    <span>&bull;</span>
                    <span>
                      {b.places_booked} {b.places_booked === 1 ? "seat" : "seats"}
                    </span>
                    <span>&bull;</span>
                    <span>£{parseFloat(b.total_amount).toFixed(2)}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {b.status === "confirmed" && (
                    <Link href={`/after-mingle/${b.mingle.id}`}>
                      <Button className="rounded-full bg-brand-coral hover:bg-brand-coral/90 text-white px-3.5 h-8 text-[11px] font-bold uppercase tracking-wider">
                        <Sparkles className="w-3.5 h-3.5 mr-1" />
                        Review &amp; Connect
                      </Button>
                    </Link>
                  )}
                  <Link href={`/mingles/${b.mingle.id}`}>
                    <Button
                      variant="outline"
                      className="rounded-full px-4 h-8 text-[11px] font-bold uppercase tracking-wider border-border"
                    >
                      View Details
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cancellation Confirmation Modal */}
      <Dialog
        open={!!cancellingBooking}
        onOpenChange={(open) => !open && setCancellingBooking(null)}
      >
        <DialogContent className="sm:max-w-md rounded-3xl">
          <DialogHeader>
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-2">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <DialogTitle className="text-center font-heading text-xl font-bold text-brand-navy">
              Cancel Reservation?
            </DialogTitle>
            <DialogDescription className="text-center text-sm text-muted-foreground">
              Are you sure you want to cancel your reservation for{" "}
              <strong className="text-brand-navy">{cancellingBooking?.mingle?.title}</strong>? Your{" "}
              {cancellingBooking?.places_booked}{" "}
              {cancellingBooking?.places_booked === 1 ? "place" : "places"} will be immediately
              released to other members.
            </DialogDescription>

            {(() => {
              if (!cancellingBooking) return null;
              try {
                const eventTime = new Date(
                  `${cancellingBooking.mingle.event_date}T${
                    cancellingBooking.mingle.start_time || "00:00:00"
                  }`
                );
                const cutoff = cancellingBooking.mingle.cancellation_cutoff_hours ?? 48;
                const hoursLeft = (eventTime.getTime() - Date.now()) / (1000 * 60 * 60);
                if (hoursLeft >= cutoff) {
                  return (
                    <div className="mt-3 rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 text-left flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Full Refund Guaranteed:</strong> Because you are cancelling more
                        than {cutoff} hours before the experience, a 100% full refund (£
                        {parseFloat(cancellingBooking.total_amount || "0").toFixed(2)}) will be
                        credited to your original payment method via Stripe.
                      </span>
                    </div>
                  );
                }
                return (
                  <div className="mt-3 rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 text-left flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Late Cancellation Notice:</strong> This experience starts within{" "}
                      {cutoff} hours. Under mingler&apos;s cancellation policy, cancellations within{" "}
                      {cutoff} hours are non-refundable.
                    </span>
                  </div>
                );
              } catch {
                return null;
              }
            })()}
          </DialogHeader>

          <div className="mt-3">
            <label className="block text-xs font-semibold text-brand-navy mb-1.5">
              Reason for cancellation (optional):
            </label>
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Schedule conflict, feeling unwell…"
              className="w-full rounded-xl border border-border/80 bg-white p-3 text-sm text-brand-navy focus:border-brand-coral focus:outline-none focus:ring-2 focus:ring-brand-coral/20"
            />
          </div>

          <DialogFooter className="mt-5 flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancellingBooking(null)}
              className="rounded-full flex-1"
            >
              Keep My Reservation
            </Button>
            <Button
              type="button"
              onClick={handleConfirmCancel}
              disabled={isSubmittingCancel}
              className="rounded-full bg-rose-600 hover:bg-rose-700 text-white flex-1 font-bold text-xs uppercase tracking-wider"
            >
              {isSubmittingCancel ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Cancelling…
                </>
              ) : (
                "Yes, Cancel Reservation"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default MemberBookingsTab;
