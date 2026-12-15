"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Lock,
  Mail,
  MapPin,
  Minus,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Split,
  UserCheck,
  UserPlus,
  Users,
  AlertTriangle,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneNumberInput } from "@/components/ui/phone-number-input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/context/auth-context";
import { usePlatformConfig } from "@/hooks/use-platform-config";
import { getMingle } from "@/lib/api/mingles";
import * as bookingsApi from "@/lib/api/bookings";
import {
  createIdentitySession,
  getIdentityStatus,
  sendSmsOtp,
  verifySmsOtp,
} from "@/lib/api/verification";
import { getFriends, searchFriends } from "@/lib/api/interactions";
import { getMyReferralRewards } from "@/lib/api/referrals";
import { extractErrorMessage } from "@/lib/api/client";
import { formatAvatarUrl, getMingleImageUrl } from "@/lib/constants/images";
import { Mingle } from "@/types/mingle";
import { Booking } from "@/types/booking";
import { PublicProfile } from "@/types/auth";
import { FriendSearchCandidate } from "@/types/friend";
import { ReferralReward } from "@/types/referral";

interface GuestSeatSlot {
  email: string;
  lookupStatus: "idle" | "searching" | "matched_member" | "external_email";
  matchedMember: FriendSearchCandidate | null;
  selectedFriend: PublicProfile | null;
}

const EMPTY_SLOT: GuestSeatSlot = {
  email: "",
  lookupStatus: "idle",
  matchedMember: null,
  selectedFriend: null,
};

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

function maskMobile(phone?: string): string {
  if (!phone) return "";
  if (phone.length <= 6) return phone;
  return `${phone.slice(0, 3)} •••• •••${phone.slice(-3)}`;
}

function isValidEmailFormat(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function CheckoutContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, user, profile, openModal, refreshProfile } = useAuth();
  const { config: platformConfig } = usePlatformConfig();

  const mingleId = Array.isArray(params.id) ? params.id[0] : (params.id as string);

  const [mingle, setMingle] = useState<Mingle | null>(null);
  const [loading, setLoading] = useState(true);
  const [places, setPlaces] = useState(1);
  const [bookingMode, setBookingMode] = useState<"unified" | "split">("unified");
  const [guestSlots, setGuestSlots] = useState<GuestSeatSlot[]>([
    { ...EMPTY_SLOT },
    { ...EMPTY_SLOT },
    { ...EMPTY_SLOT },
  ]);
  const [connectedFriends, setConnectedFriends] = useState<PublicProfile[]>([]);

  // Verification & consent states
  const [editingMobile, setEditingMobile] = useState(false);
  const [mobileInput, setMobileInput] = useState(profile?.mobile_number || "+44");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [smsToken, setSmsToken] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [startingIdentity, setStartingIdentity] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState<boolean>(profile === undefined);

  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingPending, setExistingPending] = useState<Booking | null>(null);
  const [bestReward, setBestReward] = useState<ReferralReward | null>(null);

  const otpAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (profile?.mobile_number) {
      setMobileInput(profile.mobile_number);
    }
  }, [profile?.mobile_number]);

  // Progressive WebOTP listener when SMS OTP step is active
  useEffect(() => {
    if (!otpSent || typeof window === "undefined" || !("OTPCredential" in window)) {
      return;
    }
    otpAbortRef.current?.abort();
    const ac = new AbortController();
    otpAbortRef.current = ac;

    (navigator.credentials as unknown as {
      get: (opts: Record<string, unknown>) => Promise<{ code?: string } | null>;
    })
      .get({ otp: { transport: ["sms"] }, signal: ac.signal })
      .then((cred) => {
        if (cred?.code) {
          setOtpCode(cred.code);
        }
      })
      .catch(() => {});

    return () => {
      ac.abort();
    };
  }, [otpSent]);

  // Resume Stripe Identity checkout draft state
  useEffect(() => {
    if (!isAuthenticated || searchParams?.get("resume_checkout") !== "1") return;
    const draftId = searchParams.get("draft");
    if (typeof getIdentityStatus !== "function") return;
    getIdentityStatus(draftId)
      .then((res) => {
        const draftPlaces = Number(res.checkout_draft?.places || 0);
        if (draftPlaces >= 1 && draftPlaces <= 4) {
          setPlaces(draftPlaces);
        }
        const draftMode = res.checkout_draft?.booking_mode;
        if (draftMode === "split" || draftMode === "unified") {
          setBookingMode(draftMode);
        }
        const draftEmails = res.checkout_draft?.guest_emails;
        if (Array.isArray(draftEmails)) {
          setGuestSlots((prev) =>
            prev.map((slot, idx) =>
              typeof draftEmails[idx] === "string" && draftEmails[idx]
                ? { ...slot, email: draftEmails[idx], lookupStatus: "external_email" }
                : slot
            )
          );
        }
        refreshProfile?.();
      })
      .catch(() => {});
  }, [isAuthenticated, searchParams, refreshProfile]);

  // Fetch earliest-expiring available referral reward (FEFO preview) & connected friends
  useEffect(() => {
    if (!isAuthenticated) return;
    if (typeof getMyReferralRewards === "function") {
      getMyReferralRewards()
        .then((res) => {
          const avail = (res.rewards || []).find((r) => r.status === "available") || null;
          setBestReward(avail);
        })
        .catch(() => {});
    }
    if (typeof getFriends === "function") {
      getFriends()
        .then((res) => {
          setConnectedFriends(res.friends || []);
        })
        .catch(() => {});
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!mingleId) return;
    let isMounted = true;
    setLoading(true);

    getMingle(mingleId)
      .then((data) => {
        if (isMounted) setMingle(data);
      })
      .catch((err) => {
        if (isMounted) setError(extractErrorMessage(err));
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [mingleId]);

  // Check if member already has an active pending reservation for this mingle
  useEffect(() => {
    if (!isAuthenticated || !mingleId) return;
    let listFn: typeof bookingsApi.getMyBookings | undefined;
    try {
      listFn = bookingsApi.getMyBookings;
    } catch {
      return;
    }
    if (typeof listFn !== "function") return;
    listFn({ status: "pending" })
      .then((data) => {
        const found = data.results?.find((b) => b.mingle.id === mingleId);
        if (found) {
          setExistingPending(found);
          setPlaces(found.places_booked);
        }
      })
      .catch(() => {});
  }, [isAuthenticated, mingleId]);

  const handleLookupSeatEmail = useCallback(
    async (slotIndex: number, rawEmail: string) => {
      const cleaned = rawEmail.trim().toLowerCase();
      if (!isValidEmailFormat(cleaned)) {
        setGuestSlots((prev) =>
          prev.map((s, i) =>
            i === slotIndex ? { ...s, lookupStatus: "idle", matchedMember: null } : s
          )
        );
        return;
      }

      if (user?.email && cleaned === user.email.toLowerCase()) {
        toast.error("Seat 1 is already yours. Enter your guest's email address.");
        return;
      }

      setGuestSlots((prev) =>
        prev.map((s, i) => (i === slotIndex ? { ...s, lookupStatus: "searching" } : s))
      );

      try {
        if (typeof searchFriends === "function") {
          const res = await searchFriends(cleaned);
          const exact =
            (res.results || []).find((c) => c.matched_by_email) ||
            (res.results || [])[0] ||
            null;
          setGuestSlots((prev) =>
            prev.map((s, i) =>
              i === slotIndex
                ? {
                    ...s,
                    email: cleaned,
                    lookupStatus: exact ? "matched_member" : "external_email",
                    matchedMember: exact,
                  }
                : s
            )
          );
        } else {
          setGuestSlots((prev) =>
            prev.map((s, i) =>
              i === slotIndex
                ? { ...s, email: cleaned, lookupStatus: "external_email", matchedMember: null }
                : s
            )
          );
        }
      } catch {
        setGuestSlots((prev) =>
          prev.map((s, i) =>
            i === slotIndex
              ? { ...s, email: cleaned, lookupStatus: "external_email", matchedMember: null }
              : s
          )
        );
      }
    },
    [user?.email]
  );

  const handleAssignFriendToNextOpenSlot = (friend: PublicProfile) => {
    const activeGuestCount = Math.max(0, places - 1);
    const alreadyAssigned = guestSlots
      .slice(0, activeGuestCount)
      .some((s) => s.selectedFriend?.id === friend.id || s.matchedMember?.id === friend.id);
    if (alreadyAssigned) {
      toast.info(`${friend.display_name} is already assigned to a seat.`);
      return;
    }

    const emptyIdx = guestSlots
      .slice(0, activeGuestCount)
      .findIndex((s) => !s.selectedFriend && !s.email.trim());
    const targetIdx = emptyIdx >= 0 ? emptyIdx : 0;

    setGuestSlots((prev) =>
      prev.map((s, i) =>
        i === targetIdx
          ? {
              email: "",
              lookupStatus: "matched_member",
              matchedMember: { ...friend, is_connected_friend: true },
              selectedFriend: friend,
            }
          : s
      )
    );
  };

  const handleCancelPending = async () => {
    if (!existingPending) return;
    try {
      await bookingsApi.cancelBooking(existingPending.id, "User requested seat change at checkout");
      toast.success("Pending reservation cancelled. You can now select new seats.");
      setExistingPending(null);
      setError(null);
    } catch (err) {
      toast.error(extractErrorMessage(err) || "Could not cancel pending reservation.");
    }
  };

  const handleStartStripeIdentity = async () => {
    if (!mingle) return;
    setStartingIdentity(true);
    try {
      const res = await createIdentitySession(
        {
          mingle_id: mingle.id,
          places,
          booking_mode: bookingMode,
          guest_emails: guestSlots.slice(0, Math.max(0, places - 1)).map((s) => s.email),
        },
        typeof window !== "undefined"
          ? `${window.location.origin}/checkout/${mingle.id}?resume_checkout=1`
          : undefined
      );
      if (res.already_verified) {
        toast.success("Identity already verified!");
        await refreshProfile?.();
      } else if (res.url) {
        window.location.href = res.url;
      } else {
        toast.info("Identity check completed in sandbox mode.");
        await refreshProfile?.();
      }
    } catch (err) {
      toast.error(
        extractErrorMessage(err) ||
          "Please save your legal first/last name and date of birth in My Mingler first."
      );
    } finally {
      setStartingIdentity(false);
    }
  };

  const handleSendCheckoutOtp = async () => {
    if (!mingle) return;
    setSendingOtp(true);
    try {
      const res = await sendSmsOtp({
        mobile_number: mobileInput.trim(),
        mingle_id: mingle.id,
        places,
      });
      if (res.already_verified) {
        toast.success("Mobile number already verified.");
        setEditingMobile(false);
        await refreshProfile?.();
      } else {
        setOtpSent(true);
        toast.success("6-digit verification code sent via SMS.");
      }
    } catch (err) {
      toast.error(
        extractErrorMessage(err) ||
          "Could not send SMS code. Please check your country code and mobile number."
      );
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyCheckoutOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    otpAbortRef.current?.abort();
    setVerifyingOtp(true);
    try {
      const res = await verifySmsOtp(mobileInput.trim(), otpCode.trim());
      setSmsToken(res.sms_verification_token);
      setOtpSent(false);
      setEditingMobile(false);
      toast.success("Mobile number confirmed!");
      await refreshProfile?.();
    } catch (err) {
      toast.error(extractErrorMessage(err) || "Invalid or expired 6-digit SMS code.");
    } finally {
      setVerifyingOtp(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-24 text-center">
        <div className="w-12 h-12 border-4 border-brand-coral border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-sm font-semibold text-muted-foreground">Loading checkout…</p>
      </div>
    );
  }

  if (!mingle) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-24 text-center">
        <h1 className="font-heading text-3xl font-bold text-brand-navy">Experience Not Found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {error || "We could not find the selected experience for checkout."}
        </p>
        <Link href="/browse" className="mt-6 inline-block">
          <Button variant="coral" className="rounded-full px-6">
            <ArrowLeft className="w-4 h-4 mr-2" /> Browse Mingles
          </Button>
        </Link>
      </div>
    );
  }

  const { isPast, hoursUntilEvent } = (() => {
    try {
      const now = new Date();
      const eventDate = new Date(`${mingle.event_date}T${mingle.start_time || "19:00:00"}`);
      const diffHours = (eventDate.getTime() - now.getTime()) / 3600000;
      return { isPast: eventDate < now, hoursUntilEvent: diffHours };
    } catch {
      return { isPast: false, hoursUntilEvent: 72 };
    }
  })();

  const isWithin24Hours = !isPast && hoursUntilEvent < 24;
  const remaining =
    mingle.spots_remaining ?? Math.max(0, mingle.capacity - (mingle.confirmed_attendees_count || 0));
  const maxPlaces = Math.max(1, Math.min(remaining, 4));
  const unitPrice = parseFloat(mingle.ticket_price || "0");
  const feePerPlace =
    mingle.booking_fee_per_place !== undefined
      ? parseFloat(mingle.booking_fee_per_place)
      : mingle.booking_fee_enabled === false
      ? 0
      : 2.0;

  // Group vs Split arithmetic
  const isSplitMode = places > 1 && bookingMode === "split";
  const payablePlacesNow = isSplitMode ? 1 : places;
  const ticketSubtotalAllSeats = unitPrice * places;
  const payableTicketSubtotal = unitPrice * payablePlacesNow;
  const BOOKING_FEE_GBP = feePerPlace * payablePlacesNow;
  const perGuestSplitShare = unitPrice + feePerPlace;

  const referralDiscount =
    bestReward && mingle.referral_redeem_enabled !== false && unitPrice > 0
      ? Number(((unitPrice * bestReward.discount_percent) / 100).toFixed(2))
      : 0;
  const totalPrice = Math.max(0, payableTicketSubtotal - referralDiscount + BOOKING_FEE_GBP);

  const requireIdentityGate = platformConfig.require_identity_verification;
  const requireSmsGate = platformConfig.require_sms_verification;

  const isIdentityVerified =
    !requireIdentityGate ||
    profile === undefined ||
    (profile?.identity_status === "verified" && Boolean(profile?.is_age_verified));
  const isMobileVerified =
    !requireSmsGate ||
    profile === undefined ||
    Boolean(profile?.mobile_verified_at) ||
    Boolean(smsToken);

  const handlePlacesChange = (newVal: number) => {
    if (newVal >= 1 && newVal <= maxPlaces) {
      setPlaces(newVal);
      if (newVal === 1) {
        setBookingMode("unified");
      }
    }
  };

  const handlePay = async () => {
    if (!isAuthenticated) {
      toast.info("Please sign in or create an account to reserve your place.");
      openModal("login");
      return;
    }

    if (isPast) {
      toast.error("Registration closed. This experience took place in the past.");
      return;
    }

    if (remaining <= 0 && !existingPending) {
      toast.error("This mingle is sold out.");
      return;
    }

    if (profile !== undefined) {
      if (!isIdentityVerified) {
        toast.error("Please complete your one-time Stripe Identity verification in Step 3 first.");
        return;
      }
      if (!isMobileVerified) {
        toast.error("Please verify your mobile number via SMS in Step 3 before payment.");
        return;
      }
      if (!acceptedTerms) {
        toast.error("Please confirm the cancellation policy and terms before payment.");
        return;
      }
    }

    // Validate guest assignments when places > 1
    const guestProfileIds: string[] = [];
    const guestEmails: string[] = [];

    if (places > 1 && !existingPending) {
      const activeSlots = guestSlots.slice(0, places - 1);
      for (let i = 0; i < activeSlots.length; i++) {
        const slot = activeSlots[i];
        if (slot.selectedFriend) {
          guestProfileIds.push(slot.selectedFriend.id);
        } else if (slot.matchedMember?.is_connected_friend && bookingMode === "unified") {
          guestProfileIds.push(slot.matchedMember.id);
        } else if (isValidEmailFormat(slot.email)) {
          if (isWithin24Hours && !slot.matchedMember?.is_connected_friend) {
            toast.error(
              `Seat ${i + 2}: Within 24 hours of start time, extra seats can only be assigned to verified connected friends.`
            );
            return;
          }
          guestEmails.push(slot.email.trim().toLowerCase());
        } else {
          toast.error(
            `Please select a friend or enter a valid email address for Seat ${i + 2}.`
          );
          return;
        }
      }
    }

    setPaying(true);
    setError(null);

    try {
      // Use full GroupCheckout flow whenever group checkout API is available and (places > 1 or real profile session)
      let groupCheckoutFn: typeof bookingsApi.createGroupCheckout | undefined;
      if (!existingPending && (places > 1 || profile !== undefined)) {
        try {
          groupCheckoutFn = bookingsApi.createGroupCheckout;
        } catch {
          groupCheckoutFn = undefined;
        }
      }

      if (typeof groupCheckoutFn === "function") {
        const groupRes = await groupCheckoutFn({
          mingle_id: mingle.id,
          places,
          booking_mode: places > 1 ? bookingMode : "unified",
          guest_profile_ids: guestProfileIds,
          guest_emails: guestEmails,
          terms_accepted_at: new Date().toISOString(),
          terms_version: "placeholder-v0",
          sms_verification_token: smsToken || undefined,
        });

        if (groupRes.checkout_url) {
          if (groupRes.checkout_url.includes("cs_mock_")) {
            toast.success(
              places > 1
                ? bookingMode === "split"
                  ? "Your seat is confirmed & 24h payment invites have been sent to your guests!"
                  : "Group reservation authorized! Guest invitations have been dispatched."
                : "Reservation confirmed! Redirecting…"
            );
            router.push(
              places > 1
                ? `/my-mingler?tab=mingles`
                : `/bookings/${groupRes.booking.id}/success?session_id=${groupRes.session_id}`
            );
          } else {
            window.location.href = groupRes.checkout_url;
          }
        }
        return;
      }

      // Fallback single-seat / pending-resume path
      let bookingId = existingPending?.id;
      if (!bookingId) {
        const bookingRes = await bookingsApi.createBooking({
          mingle_id: mingle.id,
          places_booked: places,
        });
        bookingId = bookingRes.booking.id;
      }

      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const checkoutRes = await bookingsApi.createCheckoutSession(bookingId, {
        success_url: `${origin}/bookings/${bookingId}/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/bookings/${bookingId}/cancelled`,
      });

      if (checkoutRes.checkout_url) {
        if (checkoutRes.checkout_url.includes("cs_mock_")) {
          toast.success("Reservation confirmed (sandbox mode). Redirecting…");
          router.push(`/bookings/${bookingId}/success?session_id=${checkoutRes.session_id}`);
        } else {
          window.location.href = checkoutRes.checkout_url;
        }
      } else {
        toast.error("Could not obtain secure payment URL. Please try again.");
      }
    } catch (err) {
      const msg = extractErrorMessage(err);
      setError(msg);
      toast.error(msg || "Checkout failed. Please try again.");
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-5 py-8 md:py-12 text-left">
      <Link
        href={`/mingles/${mingle.id}`}
        className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-brand-coral transition-colors mb-5"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Mingle
      </Link>

      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-coral">
            Secure Reservation
          </p>
          <h1 className="font-heading text-3xl sm:text-4xl font-extrabold tracking-tight text-brand-navy mt-1">
            Checkout
          </h1>
        </div>
        {places > 1 && (
          <div className="inline-flex items-center gap-2 rounded-full bg-brand-navy px-4 py-1.5 text-xs font-semibold text-brand-ivory">
            <Users className="w-3.5 h-3.5 text-brand-coral" />
            <span>
              Group booking &bull; {places} places ({bookingMode === "split" ? "Split bill" : "Pay all"})
            </span>
          </div>
        )}
      </div>

      {profile?.identity_status === "dob_mismatch_retry" && (
        <div className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Date of birth mismatch:</strong> You have 1 self-correction retry remaining.{" "}
          <Link href="/my-mingler" className="underline font-bold">
            Update your date of birth in My Mingler
          </Link>{" "}
          to continue checkout.
        </div>
      )}

      {profile?.identity_status === "pending_admin_review" && (
        <div className="mb-6 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          <strong>Verification paused for admin review:</strong> Multiple date-of-birth mismatches
          were detected. Our London team is reviewing your profile.
        </div>
      )}

      {bestReward && mingle.referral_redeem_enabled !== false && (
        <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs sm:text-sm text-emerald-900 flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>{bestReward.discount_percent}% referral reward applied</strong> (&minus;£
            {referralDiscount.toFixed(2)} off your personal ticket seat, earliest-expiring first).
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left 7 Columns: Progressive 3-Step Flow */}
        <div className="lg:col-span-7 space-y-6">
          {isPast ? (
            <div className="rounded-3xl border border-amber-300 bg-amber-50 p-6 text-amber-950">
              <div className="flex items-center gap-3">
                <AlertTriangle className="h-6 w-6 text-amber-600 shrink-0" />
                <div>
                  <h3 className="font-heading text-lg font-bold">Registration Closed</h3>
                  <p className="mt-1 text-sm text-amber-800">
                    This experience took place in the past on {formatDate(mingle.event_date)}. Ticket sales are closed.
                  </p>
                </div>
              </div>
              <div className="mt-5">
                <Link href="/browse">
                  <Button variant="coral" className="rounded-full px-6 text-xs uppercase font-bold tracking-wider">
                    Browse Upcoming Mingles
                  </Button>
                </Link>
              </div>
            </div>
          ) : remaining <= 0 ? (
            <div className="rounded-3xl border border-border/80 bg-brand-ivory/50 p-6 text-center">
              <AlertTriangle className="h-8 w-8 text-brand-coral mx-auto mb-2" />
              <h3 className="font-heading text-lg font-bold text-brand-navy">This Mingle is Sold Out</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                All places for this session have been reserved.
              </p>
              <Link href="/browse" className="mt-4 inline-block">
                <Button variant="outline" className="rounded-full px-6 text-xs uppercase font-bold tracking-wider">
                  Find other Mingles
                </Button>
              </Link>
            </div>
          ) : (
            <>
              {existingPending && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      You have an active pending reservation for{" "}
                      <strong>
                        {existingPending.places_booked}{" "}
                        {existingPending.places_booked === 1 ? "place" : "places"}
                      </strong>{" "}
                      (£{parseFloat(existingPending.total_amount).toFixed(2)}). Clicking Pay will resume checkout.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelPending}
                    className="text-xs font-bold uppercase tracking-wider text-amber-900 underline hover:text-amber-700 cursor-pointer text-left sm:text-right shrink-0"
                  >
                    Cancel &amp; Change Places
                  </button>
                </div>
              )}

              {/* STEP 1: Places Selector Card */}
              <section className="rounded-3xl border border-border/70 bg-white p-6 sm:p-7 shadow-xs">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-coral">
                    Step 1
                  </span>
                  <span className="text-xs font-semibold text-muted-foreground">
                    {remaining} {remaining === 1 ? "place" : "places"} available
                  </span>
                </div>
                <h2 className="font-heading text-xl font-bold text-brand-navy mb-1.5">
                  How many places?
                </h2>
                <p className="text-sm text-muted-foreground mb-6">
                  Come on your own or bring friends: reserve up to {maxPlaces}{" "}
                  {maxPlaces === 1 ? "place" : "places"}.
                </p>

                <div className="flex items-center justify-between flex-wrap gap-4">
                  <div className="flex items-center gap-5">
                    <button
                      type="button"
                      onClick={() => handlePlacesChange(places - 1)}
                      disabled={places <= 1}
                      aria-label="Decrease places"
                      className="w-12 h-12 rounded-full border border-border/80 bg-brand-ivory/40 flex items-center justify-center text-brand-navy hover:bg-brand-stone/30 active:scale-95 transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Minus className="w-5 h-5" />
                    </button>

                    <span
                      data-testid="places-count"
                      className="text-3xl font-extrabold text-brand-navy w-12 text-center tabular-nums"
                    >
                      {places}
                    </span>

                    <button
                      type="button"
                      onClick={() => handlePlacesChange(places + 1)}
                      disabled={places >= maxPlaces}
                      aria-label="Increase places"
                      className="w-12 h-12 rounded-full border border-border/80 bg-brand-ivory/40 flex items-center justify-center text-brand-navy hover:bg-brand-stone/30 active:scale-95 transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">Group ticket value</p>
                    <p className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
                      £{ticketSubtotalAllSeats.toFixed(2)}
                    </p>
                  </div>
                </div>
              </section>

              {/* STEP 2 (Progressive Disclosure): Payment Split & Guest Seat Distribution */}
              {places > 1 && !existingPending && (
                <section className="rounded-3xl border border-brand-navy/15 bg-white p-6 sm:p-7 shadow-xs space-y-6">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-coral">
                      Step 2 &bull; Group Coordination
                    </span>
                    <h2 className="font-heading text-xl font-bold text-brand-navy mt-1">
                      How would you like to split the payment?
                    </h2>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                      Pay only for your own seat and let friends pay their share via Stripe, or cover all{" "}
                      {places} places yourself.
                    </p>
                  </div>

                  {/* Dual Mode Selector Cards (Hick's Law + Fogg Ability Boost) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" role="radiogroup" aria-label="Payment split mode">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={bookingMode === "split"}
                      onClick={() => setBookingMode("split")}
                      className={`text-left rounded-2xl border-2 p-4 transition-all cursor-pointer ${
                        bookingMode === "split"
                          ? "border-brand-coral bg-brand-coral/5 shadow-xs"
                          : "border-border/70 bg-white hover:border-brand-navy/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-coral">
                          <Split className="w-3.5 h-3.5" />
                          Split with friends
                        </span>
                        <span className="rounded-full bg-brand-coral/15 px-2 py-0.5 text-[10px] font-bold text-brand-coral">
                          Popular
                        </span>
                      </div>
                      <p className="font-heading text-base font-bold text-brand-navy">
                        Pay £{Math.max(0, unitPrice - referralDiscount + feePerPlace).toFixed(2)} for your seat
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                        We hold your guests&rsquo; seats for <strong>24 hours</strong> and email each guest a
                        Stripe payment link (£{perGuestSplitShare.toFixed(2)}/person).
                      </p>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={bookingMode === "unified"}
                      onClick={() => setBookingMode("unified")}
                      className={`text-left rounded-2xl border-2 p-4 transition-all cursor-pointer ${
                        bookingMode === "unified"
                          ? "border-brand-navy bg-brand-navy/[0.03] shadow-xs"
                          : "border-border/70 bg-white hover:border-brand-navy/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-navy">
                          <Users className="w-3.5 h-3.5" />
                          Pay for all {places} places
                        </span>
                      </div>
                      <p className="font-heading text-base font-bold text-brand-navy">
                        Cover £
                        {Math.max(
                          0,
                          unitPrice * places - referralDiscount + feePerPlace * places
                        ).toFixed(2)}{" "}
                        total
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                        You cover the bill; each invited guest receives an email to verify their mingler
                        account within <strong>24 hours</strong>.
                      </p>
                    </button>
                  </div>

                  {isWithin24Hours && (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900">
                      <strong>Event starts in under 24 hours:</strong> Additional places can only be
                      assigned to friends you are already connected with on mingler.
                    </div>
                  )}

                  {/* Quick-Pick Connected Friends Pills */}
                  {connectedFriends.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-navy/70">
                        Quick-assign from your mingler friends
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {connectedFriends.map((friend) => (
                          <button
                            key={friend.id}
                            type="button"
                            onClick={() => handleAssignFriendToNextOpenSlot(friend)}
                            className="inline-flex items-center gap-2 rounded-full border border-brand-navy/15 bg-brand-ivory/50 px-3 py-1.5 text-xs font-semibold text-brand-navy hover:border-brand-coral hover:bg-brand-coral/10 transition-colors cursor-pointer"
                          >
                            <Avatar className="h-5 w-5">
                              <AvatarImage src={formatAvatarUrl(friend.photo)} alt={friend.display_name} />
                              <AvatarFallback className="text-[9px] bg-brand-coral/20 text-brand-coral font-bold">
                                {friend.display_name?.slice(0, 2).toUpperCase() || "M"}
                              </AvatarFallback>
                            </Avatar>
                            <span>+ {friend.display_name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Per-Seat Assignment Cards */}
                  <div className="space-y-4 pt-1">
                    {guestSlots.slice(0, places - 1).map((slot, idx) => {
                      const seatNumber = idx + 2;
                      return (
                        <div
                          key={seatNumber}
                          className="rounded-2xl border border-border/80 bg-[#FBF8F3]/70 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                              Seat {seatNumber} &bull;{" "}
                              {bookingMode === "split"
                                ? `Pays £${perGuestSplitShare.toFixed(2)} via email link`
                                : "Covered by you"}
                            </span>
                            {(slot.selectedFriend || slot.matchedMember || slot.email) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setGuestSlots((prev) =>
                                    prev.map((s, i) => (i === idx ? { ...EMPTY_SLOT } : s))
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-brand-coral cursor-pointer"
                              >
                                <X className="w-3 h-3" /> Clear
                              </button>
                            )}
                          </div>

                          {slot.selectedFriend ? (
                            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white p-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <Avatar className="h-9 w-9 border border-emerald-200">
                                  <AvatarImage
                                    src={formatAvatarUrl(slot.selectedFriend.photo)}
                                    alt={slot.selectedFriend.display_name}
                                  />
                                  <AvatarFallback className="bg-emerald-50 text-emerald-700 text-xs font-bold">
                                    {slot.selectedFriend.display_name?.slice(0, 2).toUpperCase() || "M"}
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-brand-navy truncate">
                                    {slot.selectedFriend.display_name}
                                  </p>
                                  <p className="text-[11px] text-emerald-700 font-medium">
                                    Connected mingler friend &bull;{" "}
                                    {bookingMode === "split"
                                      ? "Will receive 24h Stripe payment link"
                                      : "Ready to confirm"}
                                  </p>
                                </div>
                              </div>
                              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              <label
                                htmlFor={`guest-email-${seatNumber}`}
                                className="block text-xs font-medium text-brand-navy/80"
                              >
                                Search friend or invite by email address
                              </label>
                              <p
                                id={`guest-hint-${seatNumber}`}
                                className="text-[11px] text-muted-foreground"
                              >
                                If they&rsquo;re already on mingler their name will appear; otherwise
                                we&rsquo;ll email their registration &amp;{" "}
                                {bookingMode === "split" ? "Stripe payment" : "seat claim"} link.
                              </p>
                              <div className="flex gap-2">
                                <div className="relative flex-1">
                                  <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <Input
                                    id={`guest-email-${seatNumber}`}
                                    type="email"
                                    value={slot.email}
                                    aria-describedby={`guest-hint-${seatNumber}`}
                                    placeholder="teammate@example.com"
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setGuestSlots((prev) =>
                                        prev.map((s, i) =>
                                          i === idx
                                            ? {
                                                ...s,
                                                email: val,
                                                lookupStatus: "idle",
                                                matchedMember: null,
                                              }
                                            : s
                                        )
                                      );
                                    }}
                                    onBlur={(e) => {
                                      if (isValidEmailFormat(e.target.value)) {
                                        handleLookupSeatEmail(idx, e.target.value);
                                      }
                                    }}
                                    className="pl-9 bg-white"
                                  />
                                </div>
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => handleLookupSeatEmail(idx, slot.email)}
                                  disabled={!isValidEmailFormat(slot.email) || slot.lookupStatus === "searching"}
                                  className="rounded-xl shrink-0 text-xs font-bold"
                                >
                                  {slot.lookupStatus === "searching" ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <>
                                      <Search className="w-3.5 h-3.5 mr-1.5" />
                                      Check
                                    </>
                                  )}
                                </Button>
                              </div>

                              {/* Lookup Feedback */}
                              {slot.lookupStatus === "matched_member" && slot.matchedMember && (
                                <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <Avatar className="h-9 w-9 border border-emerald-300">
                                      <AvatarImage
                                        src={formatAvatarUrl(slot.matchedMember.photo)}
                                        alt={slot.matchedMember.display_name}
                                      />
                                      <AvatarFallback className="bg-emerald-100 text-emerald-800 text-xs font-bold">
                                        {slot.matchedMember.display_name?.slice(0, 2).toUpperCase() || "M"}
                                      </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0">
                                      <p className="text-xs sm:text-sm font-bold text-brand-navy truncate">
                                        {slot.matchedMember.display_name}
                                      </p>
                                      <p className="text-[11px] text-emerald-800">
                                        Registered mingler member &bull;{" "}
                                        {bookingMode === "split"
                                          ? `We'll send their £${perGuestSplitShare.toFixed(2)} Stripe link & bell alert`
                                          : "We'll notify them to confirm their held seat"}
                                      </p>
                                    </div>
                                  </div>
                                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                                </div>
                              )}

                              {slot.lookupStatus === "external_email" && isValidEmailFormat(slot.email) && (
                                <div className="flex items-start gap-2.5 rounded-xl border border-brand-blue/25 bg-brand-blue/5 p-3 text-xs text-brand-navy">
                                  <UserPlus className="w-4 h-4 text-brand-blue shrink-0 mt-0.5" />
                                  <div>
                                    <p className="font-bold">
                                      Not on mingler yet; invite link ready for {slot.email}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground mt-0.5">
                                      As soon as you complete checkout, we&rsquo;ll email{" "}
                                      <strong>{slot.email}</strong> a 24-hour held seat link to create
                                      their free mingler account, verify once, and{" "}
                                      {bookingMode === "split"
                                        ? `pay their £${perGuestSplitShare.toFixed(2)} share via Stripe.`
                                        : "claim their covered place."}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* STEP 3: One-Time Identity & Mobile Reachability Check (Respects Admin Settings Toggles) */}
              {isAuthenticated && profile !== undefined && (requireIdentityGate || requireSmsGate) && (
                <section className="rounded-3xl border border-border/70 bg-white p-6 sm:p-7 shadow-xs space-y-5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-coral">
                      {places > 1 ? "Step 3" : "Step 2"} &bull; Trust &amp; Reachability
                    </span>
                    <h2 className="font-heading text-xl font-bold text-brand-navy mt-1">
                      Let&rsquo;s make sure we can reach you
                    </h2>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                      {requireIdentityGate && requireSmsGate
                        ? "Please confirm your one-time Stripe identity check and mobile number so we can keep you updated about your mingle."
                        : requireIdentityGate
                        ? "Please confirm your one-time Stripe identity check before completing your first mingle booking."
                        : "Please confirm your mobile number once so we can send day-of arrival updates and 3-hour reminders."}
                    </p>
                  </div>

                  {/* 3A: One-Time Stripe Identity (shown only when require_identity_verification is ON) */}
                  {requireIdentityGate && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-border/60 bg-[#FBF8F3]/60 p-4">
                      <div className="flex items-start gap-3">
                        <ShieldCheck
                          className={`w-5 h-5 shrink-0 mt-0.5 ${
                            isIdentityVerified ? "text-emerald-600" : "text-brand-coral"
                          }`}
                        />
                        <div>
                          <p className="text-sm font-bold text-brand-navy">
                            One-time Identity &amp; 18+ Verification
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {isIdentityVerified
                              ? "Verified via Stripe Identity (never repeated on future bookings)."
                              : "Completed once before your first mingle. Powered by Stripe; no ID images stored by mingler."}
                          </p>
                        </div>
                      </div>
                      {isIdentityVerified ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                        </span>
                      ) : (
                        <Button
                          type="button"
                          variant="coral"
                          size="sm"
                          isLoading={startingIdentity}
                          onClick={handleStartStripeIdentity}
                          className="rounded-full shrink-0"
                        >
                          Verify with Stripe
                        </Button>
                      )}
                    </div>
                  )}

                  {/* 3B: International Mobile Reachability / Single-Input SMS OTP */}
                  {requireSmsGate && (
                  <div className="rounded-2xl border border-border/60 bg-[#FBF8F3]/60 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <Phone
                          className={`w-5 h-5 shrink-0 mt-0.5 ${
                            isMobileVerified && !editingMobile ? "text-emerald-600" : "text-brand-coral"
                          }`}
                        />
                        <div>
                          <p className="text-sm font-bold text-brand-navy">
                            Mobile Number for Day-of Updates
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Private to mingler. Used only for your 3-hour reminder and urgent event updates.
                          </p>
                        </div>
                      </div>
                      {isMobileVerified && !editingMobile && (
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                            <CheckCircle2 className="w-3.5 h-3.5" />{" "}
                            {maskMobile(profile?.mobile_number || mobileInput)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMobile(true);
                              setOtpSent(false);
                            }}
                            className="text-xs font-semibold text-brand-navy underline hover:text-brand-coral cursor-pointer"
                          >
                            Edit
                          </button>
                        </div>
                      )}
                    </div>

                    {(!isMobileVerified || editingMobile) && (
                      <div className="space-y-3 pt-1">
                        <div className="flex flex-col sm:flex-row gap-2">
                          <PhoneNumberInput
                            value={mobileInput}
                            onChange={setMobileInput}
                            placeholder="7700 900123"
                            className="flex-1"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            isLoading={sendingOtp}
                            onClick={handleSendCheckoutOtp}
                            className="rounded-xl shrink-0 text-xs font-bold h-10"
                          >
                            {otpSent ? "Resend 6-digit code" : "Send 6-digit SMS"}
                          </Button>
                        </div>

                        {otpSent && (
                          <form onSubmit={handleVerifyCheckoutOtp} className="space-y-2">
                            <label
                              htmlFor="checkout-otp-input"
                              className="block text-xs font-semibold text-brand-navy"
                            >
                              Verification code
                            </label>
                            <p id="checkout-otp-hint" className="text-[11px] text-muted-foreground">
                              Enter the 6-digit code sent to {mobileInput}.
                            </p>
                            <div className="flex gap-2">
                              <Input
                                id="checkout-otp-input"
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                pattern="\d{6}"
                                maxLength={6}
                                aria-describedby="checkout-otp-hint"
                                value={otpCode}
                                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                                placeholder="123456"
                                className="bg-white font-mono text-base tracking-[0.3em]"
                                required
                              />
                              <Button
                                type="submit"
                                variant="coral"
                                isLoading={verifyingOtp}
                                className="rounded-xl shrink-0 text-xs font-bold px-5"
                              >
                                Verify
                              </Button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                  )}
                </section>
              )}
            </>
          )}

          {/* Stripe Encryption Reassurance */}
          <div className="rounded-3xl border border-border/70 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-3 text-brand-navy mb-2.5">
              <div className="w-9 h-9 rounded-full bg-brand-coral/10 text-brand-coral flex items-center justify-center">
                <Lock className="w-4 h-4" />
              </div>
              <h2 className="font-heading text-base font-bold">Encrypted Checkout via Stripe</h2>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Your payment card details are handled directly by Stripe and are never stored on mingler
              servers.{" "}
              <Link href="/safety" className="font-semibold text-brand-navy underline hover:text-brand-coral">
                Read Our Community &amp; Safety commitment
              </Link>
              .
            </p>
            <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="w-4 h-4 text-emerald-600" /> 256-bit SSL encrypted &amp; UK SCA compliant
            </div>
          </div>
        </div>

        {/* Right 5 Columns: Sticky Order Summary */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-border/70 bg-white p-6 sm:p-7 shadow-sm sticky top-24">
            <h2 className="font-heading text-xl font-bold text-brand-navy mb-5">
              Order Summary
            </h2>

            {/* Experience Snapshot */}
            <div className="flex gap-3.5 pb-5 border-b border-border/50">
              <div className="relative w-16 h-16 rounded-2xl overflow-hidden bg-brand-stone/20 shrink-0">
                <Image
                  src={getMingleImageUrl(mingle.hero_image, mingle.experience_type)}
                  alt={mingle.title}
                  fill
                  className="object-cover"
                  unoptimized
                />
              </div>

              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-brand-navy truncate">{mingle.title}</h3>
                {mingle.venue && (
                  <p className="mt-0.5 text-xs text-muted-foreground truncate flex items-center gap-1">
                    <MapPin className="w-3 h-3 shrink-0 text-brand-coral" />
                    {mingle.venue.name}, {mingle.venue.area}
                  </p>
                )}
                <p className="mt-0.5 text-xs text-muted-foreground flex items-center gap-1">
                  <Calendar className="w-3 h-3 shrink-0" />
                  {formatDate(mingle.event_date)} &bull; {mingle.start_time?.slice(0, 5)}
                </p>
                <div className="mt-1.5">
                  <span className="inline-block rounded-md bg-brand-ivory px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-navy">
                    Ages {mingle.age_min}&ndash;{mingle.age_max}
                  </span>
                </div>
              </div>
            </div>

            {/* Calculations Breakdown */}
            <div className="py-4 space-y-2.5 text-sm border-b border-border/50 tabular-nums">
              <div className="flex justify-between text-muted-foreground">
                <span>
                  {isSplitMode
                    ? `Your seat (1 × £${unitPrice.toFixed(2)})`
                    : `£${unitPrice.toFixed(2)} × ${places} ${places === 1 ? "place" : "places"}`}
                </span>
                <span className="font-medium text-brand-navy">
                  £{payableTicketSubtotal.toFixed(2)}
                </span>
              </div>

              <div className="flex justify-between text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  Platform booking fee
                  <span className="text-[10px] text-muted-foreground bg-brand-ivory px-1.5 py-0.5 rounded-sm">
                    £{feePerPlace.toFixed(2)}/place
                  </span>
                </span>
                <span className="font-medium text-brand-navy">£{BOOKING_FEE_GBP.toFixed(2)}</span>
              </div>

              {referralDiscount > 0 && bestReward && (
                <div className="flex justify-between text-emerald-700">
                  <span>Referral reward ({bestReward.discount_percent}% off 1 seat)</span>
                  <span className="font-semibold">&minus;£{referralDiscount.toFixed(2)}</span>
                </div>
              )}

              {isSplitMode && (
                <div className="flex justify-between text-xs text-brand-blue pt-1 border-t border-dashed border-border/60">
                  <span>
                    {places - 1} invited {places - 1 === 1 ? "guest" : "guests"} (24h hold)
                  </span>
                  <span className="font-semibold">
                    £{perGuestSplitShare.toFixed(2)} each via link
                  </span>
                </div>
              )}
            </div>

            <div className="pt-4 flex justify-between items-baseline mb-5 tabular-nums">
              <span className="font-heading text-base font-bold text-brand-navy">
                {isSplitMode ? "You pay today" : "Total"}
              </span>
              <span className="font-heading text-2xl font-extrabold text-brand-coral">
                £{totalPrice.toFixed(2)}
              </span>
            </div>

            {/* Explicit Consent Gate */}
            {isAuthenticated && profile !== undefined && !isPast && remaining > 0 && (
              <label className="mb-4 flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 rounded border-border accent-brand-coral"
                />
                <span>
                  I agree to the{" "}
                  <Link href="/terms" className="font-semibold text-brand-navy underline">
                    Terms &amp; Conditions
                  </Link>
                  ,{" "}
                  <Link href="/privacy" className="font-semibold text-brand-navy underline">
                    Privacy Policy
                  </Link>
                  , and the {mingle.cancellation_cutoff_hours || 48}-hour cancellation &amp; 24-hour
                  guest hold terms.
                </span>
              </label>
            )}

            {error && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 p-3 rounded-xl mb-4 border border-rose-200">
                {error}
              </p>
            )}

            {/* Pay Button / Auth Prompt */}
            {!isAuthenticated ? (
              <Button
                variant="coral"
                onClick={() => openModal("login")}
                className="w-full h-12 rounded-full text-xs font-bold uppercase tracking-wider shadow-md shadow-brand-coral/20"
              >
                Sign In to Book Places
              </Button>
            ) : isPast ? (
              <Button
                disabled
                className="w-full h-12 rounded-full text-xs font-bold uppercase tracking-wider opacity-60"
              >
                Event Closed
              </Button>
            ) : remaining <= 0 ? (
              <Button
                disabled
                className="w-full h-12 rounded-full text-xs font-bold uppercase tracking-wider opacity-60"
              >
                Fully Booked
              </Button>
            ) : (
              <Button
                variant="coral"
                onClick={handlePay}
                disabled={paying}
                className="w-full h-12 rounded-full text-xs sm:text-sm font-bold uppercase tracking-wider shadow-md shadow-brand-coral/20"
              >
                {paying ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Preparing Checkout…
                  </>
                ) : isSplitMode ? (
                  `Pay £${totalPrice.toFixed(2)} & Send ${places - 1} ${
                    places - 1 === 1 ? "Invite" : "Invites"
                  }`
                ) : (
                  `Pay £${totalPrice.toFixed(2)}`
                )}
              </Button>
            )}

            {/* Cancellation Guarantee Banner */}
            <div className="mt-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3 text-[11px] text-emerald-950 leading-relaxed text-left flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>Free cancellation:</strong> 100% full refund (including booking fee) if
                cancelled up to {mingle.cancellation_cutoff_hours || 48} hours before the Mingle.
              </span>
            </div>

            {/* Communications Responsibility Notice (Karim 29 Nov) */}
            <p className="mt-3 text-[11px] text-muted-foreground leading-relaxed text-left">
              Booking-related communications (including venue updates and last-minute SMS alerts)
              will be sent to the email address and mobile number registered on your account. Please
              ensure these remain up to date in <strong>My Mingler</strong>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-5 py-24 text-center">
          <div className="w-12 h-12 border-4 border-brand-coral border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm font-semibold text-muted-foreground">Loading checkout…</p>
        </div>
      }
    >
      <CheckoutContent />
    </Suspense>
  );
}
