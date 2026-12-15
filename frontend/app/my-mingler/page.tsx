"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Copy,
  Gift,
  Lock,
  Settings,
  ShieldCheck,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/auth-context";
import { usePlatformConfig } from "@/hooks/use-platform-config";
import { ProfileEditor } from "@/components/profile/profile-editor";
import { SettingsPrivacyTab } from "@/components/profile/settings-privacy-tab";
import { MemberBookingsTab } from "@/components/bookings/member-bookings-tab";
import { MemberConnectionsTab } from "@/components/interactions/member-connections-tab";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { OverlappingCirclesMark } from "@/components/brand/mingler-logo";
import { getMyBookings } from "@/lib/api/bookings";
import { getFriends, getMyConnections } from "@/lib/api/interactions";
import { getMyReferralRewards } from "@/lib/api/referrals";

type MyMinglerTab = "profile" | "mingles" | "connections" | "settings";

function normalizeTab(raw: string | null): MyMinglerTab {
  if (raw === "mingles" || raw === "rewards") return "mingles";
  if (raw === "connections" || raw === "friends") return "connections";
  if (raw === "settings" || raw === "privacy") return "settings";
  return "profile";
}

function MyMinglerContent() {
  const { user, profile, isAuthenticated, isLoading, isMounted, openModal } = useAuth();
  const { config: platformConfig } = usePlatformConfig();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = React.useState<MyMinglerTab>(() =>
    normalizeTab(searchParams.get("tab"))
  );

  // Live at-a-glance KPI counters (Brief §9)
  const [upcomingCount, setUpcomingCount] = React.useState(0);
  const [socialCount, setSocialCount] = React.useState(0);
  const [incomingReqCount, setIncomingReqCount] = React.useState(0);
  const [rewardBadge, setRewardBadge] = React.useState<string | null>(null);
  const [referralCode, setReferralCode] = React.useState<string | null>(
    profile?.referral_code || null
  );

  React.useEffect(() => {
    const raw = searchParams.get("tab");
    if (raw) {
      setActiveTab(normalizeTab(raw));
    }
  }, [searchParams]);

  React.useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    const now = new Date();

    Promise.all([
      getMyBookings({ page_size: 30 }).catch(() => ({ results: [] })),
      getMyConnections().catch(() => []),
      getFriends().catch(() => ({ friends: [], incoming_requests: [] })),
      getMyReferralRewards().catch(() => ({ referral_code: null, rewards: [] })),
    ]).then(([bookingsRes, conns, friendsRes, rewardsRes]) => {
      if (cancelled) return;
      const upcoming = (bookingsRes.results || []).filter((b) => {
        if (b.status === "cancelled" || b.status === "refunded") return false;
        const dt = new Date(`${b.mingle.event_date}T${b.mingle.start_time || "00:00:00"}`);
        return dt >= now;
      });
      setUpcomingCount(upcoming.length);
      setSocialCount((conns?.length || 0) + (friendsRes.friends?.length || 0));
      setIncomingReqCount(friendsRes.incoming_requests?.length || 0);
      if (rewardsRes.referral_code) {
        setReferralCode(rewardsRes.referral_code);
      }
      const avail = (rewardsRes.rewards || []).find((r) => r.status === "available");
      setRewardBadge(avail ? `${avail.discount_percent}% off ready` : null);
    });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  if (!isMounted || isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-brand-coral border-t-transparent animate-spin" />
          <p className="text-xs uppercase tracking-widest text-muted-foreground font-bold">
            Loading your mingler space…
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full text-center space-y-6 p-8 rounded-3xl bg-white border border-border shadow-sm">
          <div className="w-16 h-16 mx-auto rounded-full bg-brand-coral/15 flex items-center justify-center text-brand-coral">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-heading font-black tracking-tight text-brand-navy">
              Sign in to My Mingler
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Manage your profile, upcoming mingles, real-life friends, and mutual connections.
            </p>
          </div>
          <div className="flex flex-col gap-3 pt-2">
            <Button
              variant="coral"
              onClick={() => openModal("login")}
              className="w-full h-12 text-sm font-bold uppercase tracking-wider rounded-xl shadow-md"
            >
              Sign In
            </Button>
            <Button
              variant="outline"
              onClick={() => openModal("register")}
              className="w-full h-12 text-sm font-bold uppercase tracking-wider rounded-xl"
            >
              Create a Free Account
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const firstName =
    profile?.display_name?.trim().split(" ")[0] ||
    profile?.legal_first_name ||
    user?.email?.split("@")[0] ||
    "Mingler";

  const tabs: Array<{
    id: MyMinglerTab;
    label: string;
    icon: React.ReactNode;
    badge?: number | string | null;
  }> = [
    { id: "profile", label: "My Profile", icon: <User className="w-4 h-4 shrink-0" /> },
    {
      id: "mingles",
      label: "My Mingles",
      icon: <Calendar className="w-4 h-4 shrink-0" />,
      badge: upcomingCount > 0 ? upcomingCount : null,
    },
    {
      id: "connections",
      label: "My Connections",
      icon: <OverlappingCirclesMark className="w-4 h-3.5 shrink-0" />,
      badge: incomingReqCount > 0 ? `${incomingReqCount} new` : null,
    },
    {
      id: "settings",
      label: "Settings & Privacy",
      icon: <Settings className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[#FBF8F3] pb-24 text-left">
      {/* Personalised Atelier Welcome Banner (Brief §9) */}
      <div className="bg-white border-b border-border/70">
        <div className="max-w-6xl mx-auto px-5 pt-8 pb-0 md:pt-10">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-7">
            <div className="flex items-center gap-4">
              <Avatar className="h-14 w-14 sm:h-16 sm:w-16 border-2 border-brand-coral/35 shadow-xs aspect-square shrink-0">
                {profile?.photo && (
                  <AvatarImage src={profile.photo} alt={profile.display_name} className="object-cover" />
                )}
                <AvatarFallback className="bg-brand-coral/15 text-brand-coral font-black text-lg">
                  {firstName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-coral">
                  my mingler
                </p>
                <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy tracking-tight mt-0.5">
                  Welcome back, {firstName}
                </h1>
                {/* At-a-glance status pills */}
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setActiveTab("mingles")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#FBF8F3] border border-border/70 px-3 py-1 font-semibold text-brand-navy hover:border-brand-coral transition-colors cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5 text-brand-coral" />
                    <span>{upcomingCount} upcoming</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("connections")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#FBF8F3] border border-border/70 px-3 py-1 font-semibold text-brand-navy hover:border-brand-coral transition-colors cursor-pointer"
                  >
                    <OverlappingCirclesMark className="w-4 h-3" />
                    <span>{socialCount} connections &amp; friends</span>
                  </button>

                  {(referralCode || profile?.referral_code) && (
                    <button
                      type="button"
                      onClick={() => {
                        const code = referralCode || profile?.referral_code || "";
                        navigator.clipboard?.writeText(code);
                        toast.success(`Referral code ${code} copied!`);
                      }}
                      title="Click to copy your personal referral code"
                      className="inline-flex items-center gap-1.5 rounded-full bg-brand-coral/10 border border-brand-coral/30 px-3 py-1 font-bold text-brand-coral hover:bg-brand-coral/15 transition-colors cursor-pointer"
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span className="font-mono tracking-wider">
                        Code: {referralCode || profile?.referral_code}
                      </span>
                      <Copy className="w-3 h-3" />
                    </button>
                  )}

                  {rewardBadge && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("mingles")}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 font-bold text-emerald-800 cursor-pointer"
                    >
                      <Gift className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{rewardBadge}</span>
                    </button>
                  )}

                  {profile?.identity_status === "verified" ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50/80 border border-emerald-200 px-3 py-1 font-semibold text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Identity verified
                    </span>
                  ) : platformConfig.require_identity_verification ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-ivory px-3 py-1 font-medium text-muted-foreground">
                      <ShieldCheck className="w-3.5 h-3.5 text-brand-navy/60" /> Verify at first booking
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <Link href="/browse" className="self-start md:self-center shrink-0">
              <Button
                variant="coral"
                className="rounded-full px-6 h-11 text-xs font-bold uppercase tracking-wider shadow-md shadow-brand-coral/20"
              >
                <span>Find your next mingle</span>
                <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </Link>
          </div>

          {/* Accessible Single-Row Underline Tablist (Modern Web Guidance `tabs`) */}
          <div
            role="tablist"
            aria-label="My Mingler sections"
            className="flex items-center gap-2 overflow-x-auto scrollbar-none"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`mymingler-tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex-none inline-flex items-center gap-2 px-4 py-3.5 text-xs sm:text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    selected
                      ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
                      : "text-muted-foreground hover:text-brand-navy"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="rounded-full bg-brand-coral/15 text-brand-coral px-2 py-0.5 text-[10px] font-extrabold">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tab Panel Container */}
      <div className="max-w-6xl mx-auto px-5 py-8 md:py-10">
        {activeTab === "profile" && (
          <div role="tabpanel" aria-labelledby="mymingler-tab-profile">
            <ProfileEditor compactSettingsInSeparateTab />
          </div>
        )}

        {activeTab === "mingles" && (
          <div role="tabpanel" aria-labelledby="mymingler-tab-mingles">
            <MemberBookingsTab showRewardsPanel />
          </div>
        )}

        {activeTab === "connections" && (
          <div role="tabpanel" aria-labelledby="mymingler-tab-connections">
            <MemberConnectionsTab />
          </div>
        )}

        {activeTab === "settings" && (
          <div role="tabpanel" aria-labelledby="mymingler-tab-settings">
            <SettingsPrivacyTab />
          </div>
        )}
      </div>
    </div>
  );
}

export default function MyMinglerPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-brand-coral border-t-transparent animate-spin" />
            <p className="text-xs uppercase tracking-widest text-muted-foreground font-bold">
              Loading…
            </p>
          </div>
        </div>
      }
    >
      <MyMinglerContent />
    </React.Suspense>
  );
}
