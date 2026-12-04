"use client";

import * as React from "react";
import { Check, Copy, Gift, Link2, Share2, Sparkles, Users } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/auth-context";
import { Button } from "@/components/ui/button";
import { getMyReferralRewards } from "@/lib/api/referrals";
import { MyReferralRewardsResponse } from "@/types/referral";

export function ReferralRewardsCard() {
  const { profile, isAuthenticated } = useAuth();
  const [data, setData] = React.useState<MyReferralRewardsResponse | null>(null);
  const [copiedCode, setCopiedCode] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);

  React.useEffect(() => {
    if (!isAuthenticated) return;
    if (typeof window !== "undefined" && !localStorage.getItem("mingler_access_token")) {
      return;
    }
    let active = true;
    getMyReferralRewards()
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const referralCode = data?.referral_code || profile?.referral_code || null;

  const getInviteUrl = () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://mingler.co.uk";
    return referralCode ? `${origin}/browse?ref=${encodeURIComponent(referralCode)}` : `${origin}/browse`;
  };

  const handleCopyCode = () => {
    if (!referralCode) return;
    navigator.clipboard?.writeText(referralCode);
    setCopiedCode(true);
    toast.success(`Referral code ${referralCode} copied!`);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyInviteLink = () => {
    if (!referralCode) return;
    const url = getInviteUrl();
    navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    toast.success("Personal referral invite link copied!");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleWhatsAppShare = () => {
    if (typeof window === "undefined" || !referralCode) return;
    const url = getInviteUrl();
    const text = `Join me on mingler for curated small-group experiences across London! Use my referral code ${referralCode} when signing up: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const rewards = data?.rewards || [];
  const pendingReferrals = data?.pending_referrals || [];
  const availableCount = rewards.filter((r) => r.status === "available").length;

  return (
    <section
      aria-label="Referral Code and Rewards"
      className="rounded-3xl border border-brand-coral/25 bg-gradient-to-br from-white via-white to-[#FBF8F3] p-6 shadow-xs space-y-5 text-left"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-brand-coral/15 text-brand-coral flex items-center justify-center shrink-0">
            <Gift className="h-5 w-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-coral">
              Bring Friends &bull; Mingle for Less
            </span>
            <h2 className="font-heading text-lg font-extrabold text-brand-navy leading-snug">
              Your Referral Code &amp; Rewards
            </h2>
          </div>
        </div>
        {availableCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 shrink-0">
            <Sparkles className="w-3 h-3" /> {availableCount} ready
          </span>
        )}
      </div>

      {/* Personal Referral Code Ticket Box */}
      <div className="rounded-2xl border-2 border-dashed border-brand-navy/20 bg-[#FBF8F3] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Your Personal Referral Code
            </p>
            <p
              data-testid="member-referral-code"
              className="mt-0.5 font-mono text-xl font-black tracking-[0.14em] text-brand-navy select-all truncate"
            >
              {referralCode || "Generating…"}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="coral"
            disabled={!referralCode}
            onClick={handleCopyCode}
            className="rounded-full px-4 h-9 text-xs font-bold shrink-0 shadow-xs"
          >
            {copiedCode ? (
              <>
                <Check className="h-3.5 w-3.5 mr-1.5" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 mr-1.5" /> Copy Code
              </>
            )}
          </Button>
        </div>

        {/* Share Link & WhatsApp Actions */}
        {referralCode && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-brand-navy/10">
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="flex-1 min-w-[135px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-white px-3 py-2 text-xs font-bold text-brand-navy hover:border-brand-coral transition-colors cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Link Copied!</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5 text-brand-coral" />
                  <span>Copy Invite Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="flex-1 min-w-[135px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50/80 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>Share via WhatsApp</span>
            </button>
          </div>
        )}
      </div>

      {/* 10% / 15% Tier Explainer */}
      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-xl border border-border/70 bg-white p-3">
          <p className="font-heading text-sm font-black text-brand-coral">10% OFF</p>
          <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
            Bring <strong>1 new friend</strong> to their first mingle
          </p>
        </div>
        <div className="rounded-xl border border-border/70 bg-white p-3">
          <p className="font-heading text-sm font-black text-brand-navy">15% OFF</p>
          <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
            Bring <strong>2+ new friends</strong> to the same mingle
          </p>
        </div>
      </div>

      {/* Pending Referred Friends */}
      {pendingReferrals.length > 0 && (
        <div className="rounded-2xl border border-brand-blue/20 bg-brand-blue/5 p-3.5 space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-blue flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            Joined with your code ({pendingReferrals.length})
          </p>
          <p className="text-xs text-brand-navy/85">
            {pendingReferrals.map((p) => p.display_name).join(", ")} &mdash; reward unlocks once they
            attend their first mingle!
          </p>
        </div>
      )}

      {/* Earned Rewards Vouchers */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Your Earned Vouchers ({rewards.length})
        </p>
        {rewards.length === 0 ? (
          <p className="text-xs text-muted-foreground leading-relaxed bg-[#FBF8F3]/70 rounded-xl p-3 border border-border/50">
            No vouchers unlocked yet. Share your code above &mdash; discounts valid for 90 days
            auto-apply to your personal seat at checkout.
          </p>
        ) : (
          <ul className="space-y-2">
            {rewards.map((r) => {
              const isAvailable = r.status === "available";
              return (
                <li
                  key={r.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-xs ${
                    isAvailable
                      ? "border-emerald-200 bg-emerald-50/50"
                      : "border-border/60 bg-white"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-brand-navy truncate">
                      {r.discount_percent}% off &middot; {r.source_mingle_title}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Expires {new Date(r.expires_at).toLocaleDateString("en-GB")}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                      isAvailable
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-brand-ivory text-brand-navy/70"
                    }`}
                  >
                    {r.status}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
