"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bell,
  Calendar,
  Download,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  Trash2,
  Volume2,
} from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { Button } from "@/components/ui/button";
import {
  AppleIcon,
  FacebookIcon,
  GoogleIcon,
  InstagramIcon,
  LinkedinIcon,
  TikTokIcon,
} from "@/components/ui/social-icons";
import { apiClient, extractErrorMessage } from "@/lib/api/client";
import { SocialAccount, SocialAccountListResponse, SocialProvider } from "@/types/auth";

const AUTH_PROVIDERS: Array<{
  id: SocialProvider;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "google", name: "Google", icon: GoogleIcon },
  { id: "apple", name: "Apple", icon: AppleIcon },
  { id: "facebook", name: "Facebook", icon: FacebookIcon },
  { id: "instagram", name: "Instagram", icon: InstagramIcon },
  { id: "tiktok", name: "TikTok", icon: TikTokIcon },
  { id: "linkedin", name: "LinkedIn", icon: LinkedinIcon },
];

export function SettingsPrivacyTab() {
  const { profile, updateProfile, refreshProfile, initiateSocialAuth, logout } = useAuth();

  const [shareBookingsDefault, setShareBookingsDefault] = React.useState(
    profile?.share_bookings_default ?? false
  );
  const [notificationsEnabled, setNotificationsEnabled] = React.useState(
    profile?.notifications_enabled ?? true
  );
  const [marketingConsent, setMarketingConsent] = React.useState(
    profile?.marketing_consent ?? false
  );
  const [soundEnabled, setSoundEnabled] = React.useState(profile?.sound_enabled ?? true);
  const [saving, setSaving] = React.useState(false);

  const [linkedAccounts, setLinkedAccounts] = React.useState<SocialAccount[]>([]);
  const [busyProvider, setBusyProvider] = React.useState<SocialProvider | null>(null);
  const [exportingData, setExportingData] = React.useState(false);
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);
  const [deletingAccount, setDeletingAccount] = React.useState(false);

  React.useEffect(() => {
    if (!profile) return;
    setShareBookingsDefault(profile.share_bookings_default ?? false);
    setNotificationsEnabled(profile.notifications_enabled ?? true);
    setMarketingConsent(profile.marketing_consent ?? false);
    setSoundEnabled(profile.sound_enabled ?? true);
  }, [profile]);

  React.useEffect(() => {
    let active = true;
    apiClient
      .get<SocialAccountListResponse>("/auth/social/accounts/")
      .then((res) => {
        if (active && res.data?.social_accounts) {
          setLinkedAccounts(res.data.social_accounts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSavePrivacy = async () => {
    setSaving(true);
    const ok = await updateProfile({
      share_bookings_default: shareBookingsDefault,
      notifications_enabled: notificationsEnabled,
      marketing_consent: marketingConsent,
      sound_enabled: soundEnabled,
    });
    setSaving(false);
    if (ok) {
      await refreshProfile();
    }
  };

  const handleToggleProvider = async (provider: SocialProvider, isLinked: boolean) => {
    setBusyProvider(provider);
    try {
      if (isLinked) {
        await apiClient.delete(`/auth/social/accounts/${provider}/`);
        setLinkedAccounts((prev) => prev.filter((a) => a.provider !== provider));
        toast.success(`Unlinked ${provider} sign-in.`);
      } else {
        await initiateSocialAuth(provider);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleExportPersonalData = async () => {
    setExportingData(true);
    try {
      const res = await apiClient.get("/profiles/me/export/");
      const blob = new Blob([JSON.stringify(res.data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mingler-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Your UK GDPR personal data archive has been downloaded.");
    } catch (err) {
      toast.error(extractErrorMessage(err) || "Could not export personal data.");
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await apiClient.post("/profiles/me/delete-account/");
      toast.success("Your personal data has been anonymized and your account closed.");
      await logout();
    } catch (err) {
      toast.error(extractErrorMessage(err) || "Could not delete account.");
      setDeletingAccount(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 text-left">
      <div className="lg:col-span-7 space-y-6">
        {/* Privacy & Booking Sharing */}
        <section className="rounded-3xl border border-border/70 bg-white p-6 sm:p-7 shadow-xs space-y-5">
          <div>
            <h2 className="font-heading text-lg font-extrabold text-brand-navy">
              Privacy &amp; Connection Sharing
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              You&rsquo;re always in control of what you share with your connections and fellow minglers.
            </p>
          </div>

          <div className="space-y-3">
            <label className="flex items-start justify-between gap-4 rounded-2xl border border-border/70 bg-[#FBF8F3]/60 p-4 cursor-pointer">
              <div className="flex items-start gap-3">
                <Calendar className="w-5 h-5 text-brand-coral shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-brand-navy">
                    Share my future mingle bookings with new connections by default
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    Prefer to keep your plans private? Switch this off at any time (globally here or
                    per connection in My Connections) and you&rsquo;ll still remain connected.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={shareBookingsDefault}
                onChange={(e) => setShareBookingsDefault(e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-brand-coral cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-2xl border border-border/70 bg-[#FBF8F3]/60 p-4 cursor-pointer">
              <div className="flex items-start gap-3">
                <Bell className="w-5 h-5 text-brand-navy shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-brand-navy">
                    Connection &amp; Activity Alerts
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    Receive alerts when mutual connections form, friends send invitations, or waitlisted
                    places open up. Essential booking &amp; 3-hour day-of updates are always sent.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => setNotificationsEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-brand-coral cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-2xl border border-border/70 bg-[#FBF8F3]/60 p-4 cursor-pointer">
              <div className="flex items-start gap-3">
                <Mail className="w-5 h-5 text-brand-blue shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-brand-navy">
                    Optional Curated London Highlights (Marketing)
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    Occasional handpicked new London experiences and mingler Curates drops. Unsubscribe
                    with one click anytime.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={marketingConsent}
                onChange={(e) => setMarketingConsent(e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-brand-coral cursor-pointer"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-2xl border border-border/70 bg-[#FBF8F3]/60 p-4 cursor-pointer">
              <div className="flex items-start gap-3">
                <Volume2 className="w-5 h-5 text-brand-navy shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-brand-navy">Celebration Chime</p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    Play a short uplifting chime when a mutual Mingle Again connection is revealed.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-brand-coral cursor-pointer"
              />
            </label>
          </div>

          <div className="pt-2 flex justify-end">
            <Button
              type="button"
              variant="coral"
              isLoading={saving}
              onClick={handleSavePrivacy}
              className="rounded-full px-7 h-11 text-xs font-bold uppercase tracking-wider"
            >
              Save Privacy Preferences
            </Button>
          </div>
        </section>

        {/* Sign-In Methods (Kept Strictly Separate From Public Social Links per Brief §9) */}
        <section className="rounded-3xl border border-border/70 bg-white p-6 sm:p-7 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-brand-coral shrink-0 mt-0.5" />
            <div>
              <h2 className="font-heading text-lg font-extrabold text-brand-navy">
                Sign-In Accounts (Private Authentication)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                Signing in with Google or Apple never publishes a social profile to other members.
                Public social links are controlled separately in My Profile.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {AUTH_PROVIDERS.map((provider) => {
              const Icon = provider.icon;
              const isLinked = linkedAccounts.some((acc) => acc.provider === provider.id);
              const isBusy = busyProvider === provider.id;

              return (
                <div
                  key={provider.id}
                  className="flex items-center justify-between rounded-2xl border border-border/70 bg-[#FBF8F3]/50 p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-white border border-border flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-brand-navy">{provider.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {isLinked ? (
                          <span className="text-emerald-700 font-semibold">Linked for sign-in</span>
                        ) : (
                          "Not linked"
                        )}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => handleToggleProvider(provider.id, isLinked)}
                    className="h-8 rounded-full text-xs font-semibold"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : isLinked ? (
                      "Unlink"
                    ) : (
                      "Link"
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Right Column: UK GDPR & Safety Summary */}
      <div className="lg:col-span-5 space-y-5">
        <div className="rounded-3xl border border-brand-navy/15 bg-white p-6 space-y-4 sticky top-28">
          <div className="flex items-center gap-2.5 text-brand-navy">
            <ShieldCheck className="w-5 h-5 text-brand-coral" />
            <h3 className="font-heading text-base font-extrabold">Your Data &amp; Safety</h3>
          </div>
          <ul className="space-y-2.5 text-xs text-muted-foreground leading-relaxed">
            <li>
              <strong className="text-brand-navy">Private contact details:</strong> Your email,
              mobile number, exact date of birth, and legal surname are never visible to other members.
            </li>
            <li>
              <strong className="text-brand-navy">Zero ID image storage:</strong> Stripe Identity
              verifies adult eligibility without storing passport or driving licence photos on mingler.
            </li>
            <li>
              <strong className="text-brand-navy">Silent Disconnect:</strong> Disconnecting from any
              connection stops booking sharing and invitations both ways without alerting them.
            </li>
          </ul>
          <div className="pt-3 border-t border-border/60 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-navy/70">
              UK GDPR Self-Service Controls
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              isLoading={exportingData}
              onClick={handleExportPersonalData}
              className="w-full justify-center rounded-xl h-10 text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Download My Personal Data (JSON)
            </Button>

            {!confirmingDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmingDelete(true)}
                className="w-full justify-center rounded-xl h-9 text-xs font-semibold text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              >
                <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                Request Account &amp; Data Deletion
              </Button>
            ) : (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-rose-900">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Permanent erasure:</strong> This anonymizes your profile, contact details,
                    and social links immediately and closes your mingler account.
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmingDelete(false)}
                    className="flex-1 rounded-xl text-xs font-semibold bg-white"
                  >
                    Keep Account
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    isLoading={deletingAccount}
                    onClick={handleDeleteAccount}
                    className="flex-1 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    Confirm Delete
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-border/60 flex flex-wrap gap-3 text-xs font-bold">
            <Link href="/safety" className="text-brand-coral hover:underline">
              Community &amp; Safety
            </Link>
            <Link href="/privacy" className="text-brand-navy hover:underline">
              Privacy Policy
            </Link>
            <Link href="/cookies" className="text-brand-navy hover:underline">
              Cookie Policy
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
