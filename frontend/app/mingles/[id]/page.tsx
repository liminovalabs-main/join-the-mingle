"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Hourglass,
  MapPin,
  Share2,
  Sparkles,
  Users,
  AlertTriangle,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { AttendeesSection } from "@/components/mingles/attendees-section";
import { MingleVenueSection } from "@/components/mingles/mingle-venue-section";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import {
  getMingle,
  getMingleAttendees,
  joinMingleWaitlist,
  leaveMingleWaitlist,
} from "@/lib/api/mingles";
import { PublicProfile } from "@/types/auth";
import { Mingle } from "@/types/mingle";

function formatDateFull(d: string): string {
  if (!d) return "";
  const date = new Date(d);
  return date.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatDuration(minutes: number): string {
  if (!minutes) return "2 hours";
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

import { getMingleImageUrl } from "@/lib/constants/images";

function MingleDetailContent() {
  const params = useParams();
  const router = useRouter();
  const { user, openModal } = useAuth();
  const isVisitor = !user;

  const mingleId = Array.isArray(params.id) ? params.id[0] : (params.id as string);

  const [mingle, setMingle] = useState<Mingle | null>(null);
  const [attendees, setAttendees] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [waitlisted, setWaitlisted] = useState(false);
  const [waitlistBusy, setWaitlistBusy] = useState(false);

  useEffect(() => {
    if (!mingleId) return;

    let isMounted = true;
    setLoading(true);

    Promise.all([
      getMingle(mingleId).catch(() => null),
      isVisitor ? Promise.resolve(null) : getMingleAttendees(mingleId).catch(() => null),
    ])
      .then(([mingleData, attendeesData]) => {
        if (!isMounted) return;
        setMingle(mingleData);
        setWaitlisted(Boolean(mingleData?.user_waitlisted));
        if (attendeesData?.attendees) {
          setAttendees(attendeesData.attendees);
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [mingleId, user, isVisitor]);

  const handleToggleWaitlist = async () => {
    if (!user) {
      openModal("login");
      return;
    }
    if (!mingle) return;
    setWaitlistBusy(true);
    try {
      if (waitlisted) {
        await leaveMingleWaitlist(mingle.id);
        setWaitlisted(false);
        toast.success("Removed from waitlist.");
      } else {
        await joinMingleWaitlist(mingle.id);
        setWaitlisted(true);
        toast.success("You're on the waitlist! We'll email you if a spot opens.");
      }
    } catch {
      toast.error("Could not update waitlist status. Please check your profile date of birth.");
    } finally {
      setWaitlistBusy(false);
    }
  };

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${mingle?.title || "Mingle"} | mingler`,
          text: `Join this social experience on Mingler: ${mingle?.title}`,
          url,
        });
      } catch {
        // User cancelled share
      }
    } else {
      navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard!");
    }
  };

  const handleJoinClick = () => {
    if (isVisitor) {
      openModal("login");
      return;
    }
    router.push(`/checkout/${mingleId}`);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-24 text-center">
        <div className="w-12 h-12 border-4 border-brand-coral border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-sm font-semibold text-muted-foreground">Loading experience details...</p>
      </div>
    );
  }

  if (!mingle) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-24 text-center">
        <h1 className="font-heading text-3xl font-bold text-brand-navy">Mingle Not Found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This experience may have been unlisted or removed.
        </p>
        <Link href="/browse" className="mt-6 inline-block">
          <Button variant="coral" className="rounded-full px-6">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Browse
          </Button>
        </Link>
      </div>
    );
  }

  // Base44 Defect #3 Fix: Past Date Lockout Guard
  const isPast = new Date(mingle.event_date) < new Date(new Date().setHours(0, 0, 0, 0));
  const remaining = mingle.spots_remaining !== undefined ? mingle.spots_remaining : Math.max(0, mingle.capacity - attendees.length);
  const isSoldOut = mingle.is_sold_out || remaining <= 0;
  const heroImage = getMingleImageUrl(mingle.hero_image, mingle.experience_type);
  const priceDisplay = parseFloat(mingle.ticket_price).toFixed(0);

  const facts = [
    {
      icon: MapPin,
      label: mingle.venue ? "Venue" : "Area",
      value: mingle.venue
        ? `${mingle.venue.name}, ${mingle.venue.area}`
        : `${mingle.approximate_area || "London"} (Sign in for exact venue)`,
    },
    {
      icon: Calendar,
      label: "Date",
      value: formatDateFull(mingle.event_date),
    },
    ...(mingle.start_time
      ? [
          {
            icon: Clock,
            label: "Start Time",
            value: mingle.start_time.slice(0, 5),
          },
        ]
      : []),
    {
      icon: Hourglass,
      label: "Duration",
      value: formatDuration(mingle.duration_minutes),
    },
    {
      icon: Users,
      label: "Group Size",
      value: `${mingle.capacity} places (${remaining} remaining)`,
    },
    {
      icon: ShieldCheck,
      label: "Cancellation",
      value: `Full refund up to ${mingle.cancellation_cutoff_hours || 48}h before`,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-5 py-6 md:py-10 text-left">
      {/* Back Button */}
      <Link
        href="/browse"
        className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-brand-coral transition-colors"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Mingles
      </Link>

      {/* Compact Above-the-Fold Snapshot: Image Left, Key Info Right (Meriam FINAL VERSION #5) */}
      <div className="mb-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left: Cover Photo */}
        <div className="lg:col-span-6 relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-brand-stone/20 shadow-sm">
          <Image
            src={heroImage}
            alt={mingle.title}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 520px"
            className="h-full w-full object-cover"
            unoptimized
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/10" />
        </div>

        {/* Right: Essential Mingle Snapshot */}
        <div className="lg:col-span-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block rounded-full bg-brand-coral/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-brand-coral">
                {mingle.experience_type_display || mingle.experience_type}
              </span>
              {mingle.is_curated && (
                <span className="inline-block rounded-full bg-amber-500 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
                  mingler Curates
                </span>
              )}
              {mingle.intent_tags?.map((tag) => (
                <span
                  key={tag}
                  className="inline-block rounded-full bg-brand-navy/8 border border-brand-navy/15 px-3 py-1 text-xs font-bold text-brand-navy"
                >
                  {tag}
                </span>
              ))}
            </div>

            <h1 className="font-heading text-2xl sm:text-3xl lg:text-4xl font-extrabold leading-tight text-brand-navy">
              {mingle.title}
            </h1>

            <div className="flex items-center justify-between gap-4 pt-1 border-y border-border/60 py-3">
              <div>
                <div className="text-3xl font-extrabold text-brand-coral">£{priceDisplay}</div>
                <div className="text-xs text-muted-foreground font-medium">
                  per person {mingle.booking_fee_enabled !== false ? "+ £2.00 booking fee" : "(no booking fee)"}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleShare}
                className="rounded-full border-border/80 px-4 text-xs font-bold uppercase tracking-wider text-brand-navy hover:text-brand-coral"
              >
                <Share2 className="w-3.5 h-3.5 mr-1.5" /> Share
              </Button>
            </div>

            {mingle.is_curated && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
                This is a <strong>mingler Curates</strong> event hosted directly with our London curation team.
                {mingle.referral_redeem_enabled === false &&
                  " Referral discounts do not apply to this curated Mingle."}
              </p>
            )}

            {/* Primary Above-the-Fold CTA (Reduces Scrolling on Desktop & Tablet) */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
              {isSoldOut && !isPast ? (
                <Button
                  variant={waitlisted ? "outline" : "coral"}
                  isLoading={waitlistBusy}
                  onClick={handleToggleWaitlist}
                  className="w-full sm:w-auto h-11 rounded-full px-7 text-xs font-bold uppercase tracking-wider"
                >
                  {waitlisted ? "Leave Waitlist" : "Join Waitlist"}
                </Button>
              ) : (
                <Button
                  variant="coral"
                  disabled={isPast}
                  onClick={handleJoinClick}
                  className="w-full sm:w-auto h-11 rounded-full px-7 text-xs font-bold uppercase tracking-wider shadow-md shadow-brand-coral/20"
                >
                  {isPast ? (
                    "Event Ended"
                  ) : (
                    <>
                      Join this mingle <Sparkles className="ml-2 h-3.5 w-3.5" />
                    </>
                  )}
                </Button>
              )}
              <span className="text-xs font-semibold text-muted-foreground">
                {isPast
                  ? "This event has already taken place"
                  : isSoldOut
                  ? "Fully booked"
                  : `${remaining} of ${mingle.capacity} spots left`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Defect #3 Fix: Past Event Warning Banner */}
      {isPast && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900 flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
          <div>
            <p className="text-sm font-bold">Registration Closed</p>
            <p className="text-xs text-amber-800">
              This experience took place in the past on {formatDateFull(mingle.event_date)}.
            </p>
          </div>
        </div>
      )}

      {/* Compact Single-Row Key Facts Strip (Dec 11 Feedback: One Line, Minimal Scroll) */}
      <div className="mb-7 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {facts.map((fact, index) => (
          <div
            key={index}
            className="rounded-2xl border border-border/60 bg-white px-3 py-2.5 shadow-2xs flex items-start gap-2"
          >
            <fact.icon className="mt-0.5 h-3.5 w-3.5 text-brand-coral shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {fact.label}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-brand-navy line-clamp-2 leading-snug">
                {fact.value}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Description */}
      <div className="prose mb-10 max-w-none">
        <h2 className="mb-3 font-heading text-2xl font-bold text-brand-navy">
          About this experience
        </h2>
        <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
          {mingle.description}
        </p>
      </div>

      {/* Confirmed & Settled On-the-Day Arrival Logistics (Tier 3 Only) */}
      {(mingle.arrival_instructions || mingle.meeting_point || mingle.contact_name) && (
        <section className="mb-10 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 space-y-2">
          <h2 className="font-heading text-lg font-bold text-emerald-950">
            Your confirmed arrival logistics
          </h2>
          {mingle.meeting_point && (
            <p className="text-sm text-emerald-900">
              <strong>Meeting point:</strong> {mingle.meeting_point}
            </p>
          )}
          {mingle.arrival_instructions && (
            <p className="text-sm text-emerald-900 whitespace-pre-line">
              {mingle.arrival_instructions}
            </p>
          )}
          {(mingle.contact_name || mingle.contact_phone) && (
            <p className="text-xs text-emerald-800 pt-1">
              On-the-day contact: {mingle.contact_name}
              {mingle.contact_phone ? ` (${mingle.contact_phone})` : ""}
            </p>
          )}
        </section>
      )}

      {/* Venue Section (Tier 2+ Only) */}
      {mingle.venue && <MingleVenueSection venueSummary={mingle.venue} />}

      {/* Dynamic Attendee Roster (Base44 Defect #5 Fix) */}
      <AttendeesSection
        count={attendees.length || mingle.confirmed_attendees_count || 0}
        attendees={attendees}
        isVisitor={isVisitor}
        onPromptAuth={() => openModal("login")}
      />

      {/* Sticky Bottom Booking Action Bar */}
      <div className="sticky bottom-0 -mx-5 bg-gradient-to-t from-background via-background/95 to-transparent px-5 pb-5 pt-4 z-30">
        <div className="rounded-3xl border border-border/70 bg-white p-4 md:p-5 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-center sm:text-left">
            {isPast ? (
              <span className="text-sm font-semibold text-muted-foreground">
                This event has already taken place
              </span>
            ) : isSoldOut ? (
              <span className="text-sm font-bold text-brand-navy">
                This mingle is fully booked
              </span>
            ) : (
              <span className="text-sm text-muted-foreground">
                Come alone or bring friends,{" "}
                <span className="font-bold text-brand-navy">
                  {remaining} {remaining === 1 ? "spot" : "spots"} left
                </span>
              </span>
            )}
          </div>

          {isSoldOut && !isPast ? (
            <Button
              variant={waitlisted ? "outline" : "coral"}
              isLoading={waitlistBusy}
              onClick={handleToggleWaitlist}
              className="w-full sm:w-auto h-12 rounded-full px-8 text-sm font-bold uppercase tracking-wider"
            >
              {waitlisted ? "Leave Waitlist" : "Join Waitlist"}
            </Button>
          ) : (
            <Button
              variant="coral"
              disabled={isPast}
              onClick={handleJoinClick}
              className="w-full sm:w-auto h-12 rounded-full px-8 text-sm font-bold uppercase tracking-wider shadow-lg shadow-brand-coral/20"
            >
              {isPast ? (
                "Event Ended"
              ) : (
                <>
                  Join this mingle <Sparkles className="ml-2 h-4 w-4" />
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MingleDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-5 py-24 text-center">
          <div className="w-12 h-12 border-4 border-brand-coral border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm font-semibold text-muted-foreground">
            Loading experience details...
          </p>
        </div>
      }
    >
      <MingleDetailContent />
    </Suspense>
  );
}

