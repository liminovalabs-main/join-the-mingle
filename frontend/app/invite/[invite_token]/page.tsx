"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ShieldCheck, Phone, CheckCircle2, AlertTriangle } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { acceptInvitation, getInvitation } from "@/lib/api/bookings";
import {
  createIdentitySession,
  getIdentityStatus,
  sendSmsOtp,
  verifySmsOtp,
} from "@/lib/api/verification";
import { Booking } from "@/types/booking";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function GuestInvitationContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, profile, openModal, refreshProfile } = useAuth();

  const inviteToken = Array.isArray(params.invite_token)
    ? params.invite_token[0]
    : (params.invite_token as string);

  const [invitation, setInvitation] = React.useState<Booking | null>(null);
  const [hostName, setHostName] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const [mobileNumber, setMobileNumber] = React.useState(profile?.mobile_number || "+44");
  const [otpSent, setOtpSent] = React.useState(false);
  const [otpCode, setOtpCode] = React.useState("");
  const [smsToken, setSmsToken] = React.useState("");
  const [acceptedTerms, setAcceptedTerms] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!isAuthenticated || !inviteToken) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (searchParams.get("resume_invite") === "1") {
          await getIdentityStatus(searchParams.get("draft"));
          await refreshProfile();
        }
        const data = await getInvitation(inviteToken);
        if (!cancelled) {
          setInvitation(data.invitation);
          setHostName(data.host_display_name);
        }
      } catch {
        if (!cancelled) {
          setError("This invitation could not be loaded or belongs to another email address.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, inviteToken, searchParams, refreshProfile]);

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center space-y-5">
        <h1 className="font-heading text-3xl font-black text-brand-navy">
          You&apos;ve been invited to a mingle
        </h1>
        <p className="text-sm text-muted-foreground">
          Sign in or create an account using the email address that received this invitation to
          claim your held seat.
        </p>
        <Button variant="coral" onClick={() => openModal("login")}>
          Sign in to view invitation
        </Button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center text-sm text-muted-foreground">
        Loading your invitation...
      </div>
    );
  }

  if (error || !invitation) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="font-heading text-2xl font-bold text-brand-navy">Invitation unavailable</h1>
        <p className="text-sm text-muted-foreground">{error}</p>
        <Link href="/browse" className="text-sm font-bold text-brand-coral underline">
          Browse upcoming mingles
        </Link>
      </div>
    );
  }

  const isIdentityVerified = profile?.identity_status === "verified" && profile?.is_age_verified;
  const isMobileVerified = Boolean(profile?.mobile_verified_at) || Boolean(smsToken);

  const handleStartIdentity = async () => {
    try {
      const res = await createIdentitySession({ invite_token: inviteToken });
      if (res.url) {
        window.location.href = res.url;
      }
    } catch {
      toast.error("Please add your legal first/last name and date of birth in My Mingler first.");
    }
  };

  const handleSendOtp = async () => {
    try {
      const res = await sendSmsOtp({ mobile_number: mobileNumber, invite_token: inviteToken });
      if (res.already_verified) {
        toast.success("Mobile number already verified.");
        await refreshProfile();
      } else {
        setOtpSent(true);
        toast.success("Verification code sent via SMS.");
      }
    } catch {
      toast.error("Could not send SMS code. Check your UK E.164 mobile number (+44...).");
    }
  };

  const handleVerifyOtp = async () => {
    try {
      const res = await verifySmsOtp(mobileNumber, otpCode);
      setSmsToken(res.sms_verification_token);
      toast.success("Mobile number verified!");
      await refreshProfile();
    } catch {
      toast.error("Invalid or expired verification code.");
    }
  };

  const handleAccept = async () => {
    if (!acceptedTerms) {
      toast.error("Please accept the Terms & Conditions to confirm your seat.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await acceptInvitation(inviteToken, {
        terms_accepted_at: new Date().toISOString(),
        terms_version: "placeholder-v0",
        sms_verification_token: smsToken || undefined,
      });
      if (res.checkout_url) {
        window.location.href = res.checkout_url;
      } else {
        toast.success("Your seat is confirmed!");
        router.push("/my-mingler");
      }
    } catch {
      toast.error("Could not accept invitation. Please verify your identity and mobile number.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-5 py-12 space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-coral">
          Group Invitation from {hostName}
        </p>
        <h1 className="font-heading text-3xl font-black text-brand-navy">
          {invitation.mingle.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {invitation.mingle.event_date}
          {invitation.mingle.venue ? ` · ${invitation.mingle.venue.name}` : ""}
        </p>
      </header>

      <section className="rounded-2xl border border-brand-stone/30 bg-white p-6 space-y-4">
        <h2 className="font-heading text-base font-bold text-brand-navy flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-brand-coral" />
          Step 1: Identity &amp; 18+ Verification
        </h2>
        {isIdentityVerified ? (
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Identity verified
          </p>
        ) : (
          <Button variant="coral" onClick={handleStartIdentity}>
            Verify identity with Stripe
          </Button>
        )}
      </section>

      <section className="rounded-2xl border border-brand-stone/30 bg-white p-6 space-y-4">
        <h2 className="font-heading text-base font-bold text-brand-navy flex items-center gap-2">
          <Phone className="h-5 w-5 text-brand-coral" />
          Step 2: First-Booking Mobile Verification
        </h2>
        {isMobileVerified ? (
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Mobile verified (used only for 3h &amp; urgent mingle updates)
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="+447700900123"
              />
              <Button type="button" variant="outline" onClick={handleSendOtp}>
                Send code
              </Button>
            </div>
            {otpSent && (
              <div className="flex gap-2">
                <Input
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="6-digit SMS code"
                />
                <Button type="button" variant="coral" onClick={handleVerifyOtp}>
                  Verify
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      <label className="flex items-start gap-2.5 text-xs text-muted-foreground cursor-pointer">
        <input
          type="checkbox"
          checked={acceptedTerms}
          onChange={(e) => setAcceptedTerms(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          I agree to the{" "}
          <Link href="/terms" className="underline text-brand-coral">
            Terms &amp; Conditions
          </Link>{" "}
          and confirm my attendance.
        </span>
      </label>

      <Button
        variant="coral"
        className="w-full h-12"
        isLoading={submitting}
        disabled={!isIdentityVerified || !isMobileVerified || !acceptedTerms}
        onClick={handleAccept}
      >
        {invitation.settlement_mode === "split_invitee"
          ? "Continue to Payment"
          : "Confirm My Held Seat"}
      </Button>
    </div>
  );
}

export default function GuestInvitationPage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-xl px-5 py-20 text-center text-sm text-muted-foreground">
          Loading your invitation...
        </div>
      }
    >
      <GuestInvitationContent />
    </React.Suspense>
  );
}
