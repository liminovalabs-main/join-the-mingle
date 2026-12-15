"use client";

import * as React from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/auth-context";
import { usePlatformConfig } from "@/hooks/use-platform-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneNumberInput } from "@/components/ui/phone-number-input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Bell,
  Camera,
  CheckCircle2,
  Eye,
  Lock,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import {
  AppleIcon,
  FacebookIcon,
  GoogleIcon,
  InstagramIcon,
  LinkedinIcon,
  TikTokIcon,
} from "@/components/ui/social-icons";
import { apiClient, extractErrorMessage } from "@/lib/api/client";
import { createIdentitySession } from "@/lib/api/verification";
import { SocialAccount, SocialAccountListResponse, SocialProvider } from "@/types/auth";
import { calcAgeGroupFromDob } from "@/lib/utils/age";
import { VerifiedBadge } from "@/components/profile/verified-badge";
import { ReferralRewardsCard } from "@/components/profile/referral-rewards-card";

const SUGGESTED_INTERESTS = [
  "Wine Tasting",
  "Cocktail Mixing",
  "Supper Clubs",
  "Jazz & Live Music",
  "Contemporary Art",
  "Theater & West End",
  "Culinary Arts",
  "Outdoors & Walks",
  "Running & Fitness",
  "Book Clubs",
  "Culture & Museums",
  "Coffee & Roasteries",
];

const SOCIAL_PROVIDERS: Array<{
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

export interface ProfileEditorProps {
  compactSettingsInSeparateTab?: boolean;
}

export function ProfileEditor({ compactSettingsInSeparateTab = false }: ProfileEditorProps = {}) {
  const { profile, updateProfile, refreshProfile, initiateSocialAuth } = useAuth();
  const { config: platformConfig } = usePlatformConfig();

  const [displayName, setDisplayName] = React.useState(profile?.display_name || "");
  const [legalFirstName, setLegalFirstName] = React.useState(profile?.legal_first_name || "");
  const [legalLastName, setLegalLastName] = React.useState(profile?.legal_last_name || "");
  const [mobileNumber, setMobileNumber] = React.useState(profile?.mobile_number || "");
  const [photo, setPhoto] = React.useState(profile?.photo || "");
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [bio, setBio] = React.useState(profile?.bio || "");
  const [gender, setGender] = React.useState(profile?.gender || "");
  const [relationshipStatus, setRelationshipStatus] = React.useState(
    profile?.relationship_status || ""
  );
  const [shareRelationshipStatus, setShareRelationshipStatus] = React.useState(
    profile?.share_relationship_status ?? false
  );
  const [dateOfBirth, setDateOfBirth] = React.useState(profile?.date_of_birth || "");
  const [interests, setInterests] = React.useState<string[]>(profile?.interests || []);
  const [instagramHandle, setInstagramHandle] = React.useState(
    profile?.instagram_handle || ""
  );
  const [linkedinUrl, setLinkedinUrl] = React.useState(profile?.linkedin_url || "");
  const [soundEnabled, setSoundEnabled] = React.useState(profile?.sound_enabled ?? true);
  const [notificationsEnabled, setNotificationsEnabled] = React.useState(
    profile?.notifications_enabled ?? true
  );

  const [isSaving, setIsSaving] = React.useState(false);
  const [startingKyc, setStartingKyc] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  const [linkedAccounts, setLinkedAccounts] = React.useState<SocialAccount[]>([]);
  const [unlinkingProvider, setUnlinkingProvider] = React.useState<SocialProvider | null>(null);
  const [connectingProvider, setConnectingProvider] = React.useState<SocialProvider | null>(null);

  React.useEffect(() => {
    let isMounted = true;
    apiClient
      .get<SocialAccountListResponse>("/auth/social/accounts/")
      .then((res) => {
        if (isMounted && res.data?.social_accounts) {
          setLinkedAccounts(res.data.social_accounts);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  React.useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name || "");
      setLegalFirstName(profile.legal_first_name || "");
      setLegalLastName(profile.legal_last_name || "");
      setMobileNumber(profile.mobile_number || "");
      setPhoto(profile.photo || "");
      setBio(profile.bio || "");
      setGender(profile.gender || "");
      setRelationshipStatus(profile.relationship_status || "");
      setShareRelationshipStatus(profile.share_relationship_status ?? false);
      setDateOfBirth(profile.date_of_birth || "");
      setInterests(profile.interests || []);
      setInstagramHandle(profile.instagram_handle || "");
      setLinkedinUrl(profile.linkedin_url || "");
      setSoundEnabled(profile.sound_enabled ?? true);
      setNotificationsEnabled(profile.notifications_enabled ?? true);
    }
  }, [profile]);

  React.useEffect(() => {
    return () => {
      if (photoPreview && photoPreview.startsWith("blob:")) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const handleDisconnect = async (provider: SocialProvider) => {
    try {
      setUnlinkingProvider(provider);
      await apiClient.delete(`/auth/social/accounts/${provider}/`);
      setLinkedAccounts((prev) => prev.filter((acc) => acc.provider !== provider));
      toast.success(
        `Disconnected ${provider.charAt(0).toUpperCase() + provider.slice(1)} account.`
      );
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setUnlinkingProvider(null);
    }
  };

  const handleConnect = async (provider: SocialProvider) => {
    try {
      setConnectingProvider(provider);
      await initiateSocialAuth(provider);
    } finally {
      setConnectingProvider(null);
    }
  };

  const toggleInterest = (tag: string) => {
    setInterests((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast.error("Please select a valid image file (PNG, JPEG, WEBP, or GIF).");
      return;
    }

    const MAX_SIZE_MB = 5;
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      toast.error(`Image file must be under ${MAX_SIZE_MB}MB.`);
      return;
    }

    if (photoPreview && photoPreview.startsWith("blob:")) {
      URL.revokeObjectURL(photoPreview);
    }

    const objectUrl = URL.createObjectURL(file);
    setPhotoFile(file);
    setPhotoPreview(objectUrl);
    toast.success("Photo selected from device. Click 'Save Changes' to apply.");
  };

  const handleRemovePhoto = () => {
    if (photoPreview && photoPreview.startsWith("blob:")) {
      URL.revokeObjectURL(photoPreview);
    }
    setPhotoFile(null);
    setPhotoPreview(null);
    setPhoto("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    toast.info("Photo cleared. Click 'Save Changes' to update.");
  };

  const handleStartIdentity = async () => {
    setStartingKyc(true);
    try {
      const res = await createIdentitySession(
        undefined,
        typeof window !== "undefined" ? `${window.location.origin}/my-mingler` : undefined
      );
      if (res.already_verified) {
        toast.success("Your identity is already verified.");
        await refreshProfile();
      } else if (res.url) {
        window.location.href = res.url;
      }
    } catch (err) {
      toast.error(
        extractErrorMessage(err) ||
          "Save your legal first/last name and date of birth first, then start verification."
      );
    } finally {
      setStartingKyc(false);
    }
  };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};

    if (!displayName.trim()) {
      errs.displayName = "Display name is required.";
    }

    if (instagramHandle.trim()) {
      const cleanHandle = instagramHandle.trim().replace(/^@/, "");
      const igRegex = /^[a-zA-Z0-9._]{1,30}$/;
      if (!igRegex.test(cleanHandle)) {
        errs.instagramHandle =
          "Valid handle letters, numbers, dots, and underscores (max 30 chars).";
      }
    }

    if (linkedinUrl.trim()) {
      const liRegex = /^https?:\/\/(www\.)?linkedin\.com\/in\/[\w-]+\/?$/;
      if (!liRegex.test(linkedinUrl.trim())) {
        errs.linkedinUrl =
          "Enter a valid profile URL (e.g., https://linkedin.com/in/your-name).";
      }
    }

    if (dateOfBirth) {
      const birthDate = new Date(dateOfBirth);
      const today = new Date();
      let age = today.getFullYear() - birthDate.getFullYear();
      const m = today.getMonth() - birthDate.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
        age--;
      }
      if (age < 18) {
        errs.dateOfBirth = "You must be at least 18 years old to join Mingler.";
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSaving(true);
    let success = false;

    if (photoFile) {
      const formData = new FormData();
      formData.append("photo", photoFile);
      formData.append("display_name", displayName.trim());
      formData.append("legal_first_name", legalFirstName.trim());
      formData.append("legal_last_name", legalLastName.trim());
      if (mobileNumber.trim()) formData.append("mobile_number", mobileNumber.trim());
      formData.append("bio", bio.trim());
      if (gender) formData.append("gender", gender);
      if (relationshipStatus) formData.append("relationship_status", relationshipStatus);
      formData.append("share_relationship_status", String(shareRelationshipStatus));
      if (dateOfBirth) formData.append("date_of_birth", dateOfBirth);
      formData.append("interests", JSON.stringify(interests));
      formData.append("instagram_handle", instagramHandle.trim().replace(/^@/, ""));
      formData.append("linkedin_url", linkedinUrl.trim());
      formData.append("sound_enabled", String(soundEnabled));
      formData.append("notifications_enabled", String(notificationsEnabled));

      success = await updateProfile(formData);
      if (success) {
        setPhotoFile(null);
      }
    } else {
      const payload: Record<string, unknown> = {
        display_name: displayName.trim(),
        legal_first_name: legalFirstName.trim(),
        legal_last_name: legalLastName.trim(),
        mobile_number: mobileNumber.trim() || undefined,
        bio: bio.trim(),
        gender: gender as "Male" | "Female" | "Non-binary" | "Prefer not to say" | "",
        relationship_status: relationshipStatus as
          | "Single"
          | "In a relationship"
          | "Married"
          | "Prefer not to say"
          | "",
        share_relationship_status: shareRelationshipStatus,
        date_of_birth: dateOfBirth || undefined,
        interests,
        instagram_handle: instagramHandle.trim().replace(/^@/, ""),
        linkedin_url: linkedinUrl.trim(),
        sound_enabled: soundEnabled,
        notifications_enabled: notificationsEnabled,
      };

      if (photo === "" && profile?.photo) {
        payload.photo = null;
      }

      success = await updateProfile(payload as never);
    }

    setIsSaving(false);
    if (success) {
      await refreshProfile();
    }
  };

  const getInitials = (name?: string) => {
    if (!name) return "M";
    return name
      .trim()
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  };

  // Live Profile Readiness Score (reflects all active profile milestones as the user edits)
  const readinessItems = [
    { label: "Display name", done: displayName.trim().length >= 2 },
    { label: "Gender", done: Boolean(gender) },
    { label: "Photo", done: Boolean(photoPreview || photo) },
    { label: "Short bio", done: bio.trim().length >= 5 },
    { label: "Interests", done: interests.length >= 1 },
    ...(platformConfig.require_identity_verification
      ? [{ label: "Identity verified", done: profile?.identity_status === "verified" }]
      : []),
  ];
  const completedCount = readinessItems.filter((i) => i.done).length;
  const readinessPct = Math.round((completedCount / readinessItems.length) * 100);
  const publicAgeBand = calcAgeGroupFromDob(dateOfBirth) || profile?.age_group || "";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-left">
      {/* LEFT 7 COLUMNS: Segmented Form Cards */}
      <form onSubmit={handleSave} className="lg:col-span-7 space-y-6">
        {/* Profile Readiness Bar */}
        <div className="rounded-3xl border border-brand-navy/10 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-brand-navy">Profile readiness</span>
            <span
              className={`tabular-nums ${
                readinessPct === 100 ? "text-emerald-700" : "text-brand-coral"
              }`}
            >
              {readinessPct}% complete
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-brand-ivory overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                readinessPct === 100 ? "bg-emerald-600" : "bg-brand-coral"
              }`}
              style={{ width: `${readinessPct}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {readinessItems.map((item) => (
              <span
                key={item.label}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  item.done
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-brand-ivory text-muted-foreground"
                }`}
              >
                {item.done ? "✓" : "○"} {item.label}
              </span>
            ))}
          </div>
        </div>

        {/* CARD 1: Photo Upload & Public Identity */}
        <div className="rounded-3xl bg-white border border-border/70 p-6 sm:p-7 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row items-center gap-5 pb-5 border-b border-border/60">
            <div className="relative group shrink-0">
              <Avatar className="h-24 w-24 border-2 border-brand-coral/40 shadow-sm aspect-square shrink-0">
                {(photoPreview || photo) && (
                  <AvatarImage
                    src={photoPreview || photo}
                    alt={displayName}
                    className="object-cover"
                  />
                )}
                <AvatarFallback className="text-xl font-black bg-brand-coral/15 text-brand-coral">
                  {getInitials(displayName)}
                </AvatarFallback>
              </Avatar>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer focus:opacity-100"
                title="Upload photo from device"
                aria-label="Upload photo from device"
              >
                <Camera className="h-6 w-6 mb-0.5" />
                <span className="text-[10px] font-bold uppercase tracking-wider">Change</span>
              </button>
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2">
              <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                <h2 className="text-xl font-heading font-extrabold tracking-tight text-brand-navy">
                  {displayName || "Your mingler profile"}
                </h2>
                <VerifiedBadge verified={Boolean(profile?.is_age_verified)} />
              </div>
              <p className="text-xs text-muted-foreground">
                Upload a clear, welcoming photo of yourself (PNG, JPG, or WEBP up to 5MB).
              </p>

              <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  accept="image/png, image/jpeg, image/webp, image/gif"
                  className="hidden"
                  data-testid="profile-photo-file-input"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 px-4 rounded-full text-xs font-bold gap-1.5 border-brand-coral/40 text-brand-navy hover:bg-brand-coral/10 hover:border-brand-coral"
                >
                  <Upload className="h-3.5 w-3.5 text-brand-coral" />
                  <span>Upload from Device</span>
                </Button>

                {(photoPreview || photo) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleRemovePhoto}
                    className="h-9 px-3 rounded-full text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1" />
                    Remove Photo
                  </Button>
                )}
              </div>

              {photoFile && (
                <p className="text-[11px] text-emerald-700 font-semibold">
                  ✓ Ready to upload: {photoFile.name}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-brand-navy/80">
                First / Display Name *
              </label>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                error={errors.displayName}
                placeholder="e.g. Alex"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-brand-navy/80">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-coral cursor-pointer"
              >
                <option value="">Select gender</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Non-binary">Non-binary</option>
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-brand-navy/80">
              Short Bio
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Pottery curious, natural wine fan, and always up for trying a new East London kitchen…"
              className="flex w-full rounded-xl border border-input bg-white p-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-coral"
            />
          </div>

          <div className="rounded-2xl border border-border/60 bg-[#FBF8F3]/60 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-brand-navy/80">
                  Optional Relationship Status
                </label>
                <select
                  value={relationshipStatus}
                  onChange={(e) => setRelationshipStatus(e.target.value)}
                  className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-coral cursor-pointer"
                >
                  <option value="">Prefer not to say</option>
                  <option value="Single">Single</option>
                  <option value="In a relationship">In a relationship</option>
                  <option value="Married">Married</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>
              <label className="flex items-center gap-2.5 text-xs text-brand-navy/80 cursor-pointer pt-2 sm:pt-5">
                <input
                  type="checkbox"
                  checked={shareRelationshipStatus}
                  onChange={(e) => setShareRelationshipStatus(e.target.checked)}
                  className="h-4 w-4 rounded accent-brand-coral cursor-pointer"
                />
                <span>Show relationship status on my member profile</span>
              </label>
            </div>
          </div>
        </div>

        {/* CARD 2: Interests (Brief §9 exact customer copy) */}
        <div className="rounded-3xl bg-white border border-border/70 p-6 sm:p-7 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-heading font-extrabold text-brand-navy">
              What do you love doing?
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Creativity, food &amp; drink, outdoors, culture, fitness &amp; wellness.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {SUGGESTED_INTERESTS.map((tag) => {
              const isSelected = interests.includes(tag);
              return (
                <button
                  type="button"
                  key={tag}
                  onClick={() => toggleInterest(tag)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    isSelected
                      ? "bg-brand-coral text-white shadow-xs"
                      : "bg-[#FBF8F3] border border-border/70 text-brand-navy hover:border-brand-coral/50"
                  }`}
                >
                  {isSelected ? `✓ ${tag}` : `+ ${tag}`}
                </button>
              );
            })}
          </div>
        </div>

        {/* CARD 3: Voluntary Social Profiles (Brief §9 exact customer copy) */}
        <div className="rounded-3xl bg-white border border-border/70 p-6 sm:p-7 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-heading font-extrabold text-brand-navy">
              Connect your social profiles
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
              Let fellow minglers get to know you a little better. Choose which social profiles
              you&rsquo;d like to share with other logged-in minglers. It&rsquo;s entirely optional,
              and you&rsquo;re always in control.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-brand-navy/80 flex items-center gap-1.5">
                <InstagramIcon className="w-3.5 h-3.5 text-pink-600" />
                Instagram Handle
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-sm text-muted-foreground">@</span>
                <Input
                  value={instagramHandle}
                  onChange={(e) => setInstagramHandle(e.target.value)}
                  error={errors.instagramHandle}
                  placeholder="username"
                  className="pl-7"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-brand-navy/80 flex items-center gap-1.5">
                <LinkedinIcon className="w-3.5 h-3.5 text-blue-600" />
                LinkedIn Profile URL
              </label>
              <Input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                error={errors.linkedinUrl}
                placeholder="https://linkedin.com/in/alex"
              />
            </div>
          </div>
        </div>

        {/* CARD 4: Private Verification Vault (Never Exposed Publicly) */}
        <div className="rounded-3xl bg-white border border-brand-navy/15 p-6 sm:p-7 shadow-xs space-y-5">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-border/60">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-2xl bg-brand-navy text-brand-ivory flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4 text-brand-coral" />
              </div>
              <div>
                <h3 className="text-base font-heading font-extrabold text-brand-navy">
                  Private Verification Details
                </h3>
                <p className="text-xs text-muted-foreground">
                  {platformConfig.require_identity_verification
                    ? "Kept strictly private. Used only for your one-time Stripe Identity check and day-of mingle SMS updates."
                    : "Kept strictly private. Used only for age confirmation and day-of mingle arrival updates."}
                </p>
              </div>
            </div>
            {profile?.identity_status === "verified" ? (
              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[11px] font-bold shrink-0">
                <CheckCircle2 className="w-3 h-3 mr-1" /> Identity Verified
              </Badge>
            ) : platformConfig.require_identity_verification ? (
              <Button
                type="button"
                size="sm"
                variant="coral"
                isLoading={startingKyc}
                onClick={handleStartIdentity}
                className="rounded-full text-xs font-bold shrink-0"
              >
                Verify Identity
              </Button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Legal First Name
              </label>
              <Input
                value={legalFirstName}
                onChange={(e) => setLegalFirstName(e.target.value)}
                placeholder="As shown on ID"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Legal Last Name
              </label>
              <Input
                value={legalLastName}
                onChange={(e) => setLegalLastName(e.target.value)}
                placeholder="As shown on ID"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="dob-input"
                className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
              >
                Date of Birth (18+ requirement)
              </label>
              <Input
                id="dob-input"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                disabled={profile?.identity_status === "verified"}
                error={errors.dateOfBirth}
              />
              <p className="text-[11px] text-muted-foreground">
                Only age band (<strong className="text-brand-navy">{publicAgeBand || "—"}</strong>) is
                visible to logged-in members.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Mobile Number (Private)
              </label>
              <PhoneNumberInput
                value={mobileNumber}
                onChange={setMobileNumber}
                placeholder="7700 900123"
                ariaLabel="Mobile number"
              />
              <p className="text-[11px] text-muted-foreground">
                {profile?.mobile_verified_at
                  ? "✓ Mobile verified (editing requires a fresh 6-digit SMS check at checkout)."
                  : "Used only for urgent day-of arrival updates."}
              </p>
            </div>
          </div>
        </div>

        {/* Standalone fallback sections (kept when rendered outside 4-tab My Mingler) */}
        {!compactSettingsInSeparateTab && (
          <>
            <div className="p-6 rounded-3xl bg-white border border-border/70 shadow-xs space-y-4">
              <h3 className="text-base font-heading font-extrabold text-brand-navy border-b border-border/60 pb-3">
                App Preferences
              </h3>
              <div className="space-y-3">
                <label className="flex items-center justify-between p-3 rounded-xl border border-border hover:bg-brand-stone/10 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <Volume2 className="w-5 h-5 text-brand-navy/80" />
                    <div>
                      <p className="text-xs font-bold text-brand-navy">Sound Effects</p>
                      <p className="text-[11px] text-muted-foreground">
                        Play uplifting chime on mutual connection reveals.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => setSoundEnabled(e.target.checked)}
                    className="h-4 w-4 rounded accent-brand-coral cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-border hover:bg-brand-stone/10 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <Bell className="w-5 h-5 text-brand-navy/80" />
                    <div>
                      <p className="text-xs font-bold text-brand-navy">Email Notifications</p>
                      <p className="text-[11px] text-muted-foreground">
                        Receive booking confirmations and mutual connection alerts.
                      </p>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={notificationsEnabled}
                    onChange={(e) => setNotificationsEnabled(e.target.checked)}
                    className="h-4 w-4 rounded accent-brand-coral cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white border border-border/70 shadow-xs space-y-4">
              <div className="border-b border-border/60 pb-3">
                <h3 className="text-base font-heading font-extrabold text-brand-navy">
                  Connected Accounts
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Manage sign-in providers separately from public social profile links.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SOCIAL_PROVIDERS.map((provider) => {
                  const Icon = provider.icon;
                  const isLinked = linkedAccounts.some((acc) => acc.provider === provider.id);
                  const isUnlinking = unlinkingProvider === provider.id;
                  const isConnecting = connectingProvider === provider.id;

                  return (
                    <div
                      key={provider.id}
                      className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-brand-stone/10"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-white border border-border flex items-center justify-center text-brand-navy">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-brand-navy">{provider.name}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {isLinked ? "Connected" : "Not connected"}
                          </p>
                        </div>
                      </div>
                      {isLinked ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isUnlinking}
                          onClick={() => handleDisconnect(provider.id)}
                          className="h-8 px-3 text-xs text-rose-600 border-rose-200"
                        >
                          {isUnlinking ? <Loader2 className="w-3 h-3 animate-spin" /> : "Disconnect"}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isConnecting}
                          onClick={() => handleConnect(provider.id)}
                          className="h-8 px-3 text-xs text-brand-navy border-border"
                        >
                          {isConnecting ? <Loader2 className="w-3 h-3 animate-spin" /> : "Connect"}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <div className="flex justify-end pt-1">
          <Button
            type="submit"
            variant="coral"
            isLoading={isSaving}
            className="px-8 h-12 text-sm font-bold uppercase tracking-wider rounded-full shadow-md"
          >
            Save Changes
          </Button>
        </div>
      </form>

      {/* RIGHT 5 COLUMNS: Sticky Live Member Card Preview (Untitled UI / Luma Pattern) */}
      <aside className="lg:col-span-5 lg:sticky lg:top-28 space-y-4">
        <div className="rounded-3xl border border-brand-navy/15 bg-white p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-border/60 pb-3.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-navy">
              <Eye className="w-4 h-4 text-brand-coral" />
              <span>Live Profile Preview</span>
            </div>
            <span className="text-[11px] text-muted-foreground">Logged-in minglers view</span>
          </div>

          <div className="rounded-2xl border border-border/60 bg-[#FBF8F3] p-5 space-y-4">
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16 border-2 border-white shadow-sm aspect-square shrink-0">
                {(photoPreview || photo) && (
                  <AvatarImage
                    src={photoPreview || photo}
                    alt={displayName || "Preview"}
                    className="object-cover"
                  />
                )}
                <AvatarFallback className="bg-brand-coral/15 text-brand-coral font-black text-lg">
                  {getInitials(displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-heading text-lg font-extrabold text-brand-navy truncate">
                    {displayName || "Your Name"}
                  </p>
                  {profile?.identity_status === "verified" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      <ShieldCheck className="w-3 h-3" /> Verified
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {[
                    publicAgeBand,
                    gender && gender !== "Prefer not to say" ? gender : null,
                    shareRelationshipStatus &&
                    relationshipStatus &&
                    relationshipStatus !== "Prefer not to say"
                      ? relationshipStatus
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "London mingler"}
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-brand-navy/85 leading-relaxed">
              {bio.trim() ||
                "Your short bio appears here so fellow attendees can discover shared interests before and after a mingle."}
            </p>

            {interests.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {interests.slice(0, 6).map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-white border border-border/70 px-2.5 py-0.5 text-[11px] font-medium text-brand-navy"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {(instagramHandle.trim() || linkedinUrl.trim()) && (
              <div className="pt-2 border-t border-border/50 flex items-center gap-3 text-xs font-semibold text-brand-navy/75">
                {instagramHandle.trim() && (
                  <span className="inline-flex items-center gap-1">
                    <InstagramIcon className="w-3.5 h-3.5 text-pink-600" />@
                    {instagramHandle.trim().replace(/^@/, "")}
                  </span>
                )}
                {linkedinUrl.trim() && (
                  <span className="inline-flex items-center gap-1">
                    <LinkedinIcon className="w-3.5 h-3.5 text-blue-600" />
                    LinkedIn
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-brand-navy/[0.03] border border-brand-navy/10 p-3.5 text-[11px] text-muted-foreground space-y-1">
            <p className="font-bold text-brand-navy flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Never shown to other members:
            </p>
            <p>
              Email ({profile?.email || "private"}), mobile number, exact date of birth, and legal
              surname.
            </p>
          </div>
        </div>

        {/* Referral Code, Invite Link & Earned Discounts Hub */}
        <ReferralRewardsCard />
      </aside>
    </div>
  );
}
