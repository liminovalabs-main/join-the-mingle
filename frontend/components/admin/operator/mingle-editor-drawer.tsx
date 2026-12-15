"use client";

import * as React from "react";
import { Loader2, Plus, Save, Tag, Users, X } from "lucide-react";
import { toast } from "sonner";
import { AdminMingleOperatorItem, AdminVenueItem } from "@/types/admin";
import {
  createAdminCategory,
  createAdminMingle,
  getCommissionSettings,
  updateAdminMingle,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import {
  invalidatePlatformConfigCache,
  usePlatformConfig,
} from "@/hooks/use-platform-config";
import { AdminImageUploadField } from "@/components/admin/operator/admin-image-upload-field";
import { Button } from "@/components/ui/button";

interface MingleEditorDrawerProps {
  open: boolean;
  mingle: AdminMingleOperatorItem | null;
  venues: AdminVenueItem[];
  onClose: () => void;
  onSaved: () => void;
}

const PRESET_INTENT_TAGS = [
  "Social",
  "Open to Romance",
  "New to London",
  "Networking",
  "Active & Wellness",
  "Solo-Friendly",
];

const STATUS_OPTIONS = [
  "draft",
  "submitted",
  "approved",
  "published",
  "completed",
  "cancelled",
];

/** Compute YYYY-MM-DDT18:00 two days before `eventDateIso`. */
export function computeDefaultCommitmentDeadline(eventDateIso: string): string {
  if (!eventDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(eventDateIso)) return "";
  const [y, m, d] = eventDateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 2);
  const iso = dt.toISOString().slice(0, 10);
  return `${iso}T18:00`;
}

/** Match a Venue's category label/name to a synced ExperienceCategory slug. */
function matchVenueCategorySlug(
  venueCategory: string | undefined,
  categories: Array<{ slug: string; label: string }>
): string | null {
  if (!venueCategory) return null;
  const cleaned = venueCategory.trim().toLowerCase();
  if (!cleaned) return null;

  for (const c of categories) {
    if (c.slug.toLowerCase() === cleaned || c.label.toLowerCase() === cleaned) {
      return c.slug;
    }
  }
  // Fuzzy keyword match for descriptive venue categories (e.g. "Ceramics & Pottery Studio", "Wine Bar")
  if (cleaned.includes("wine")) return "wine_tasting";
  if (cleaned.includes("cocktail") || cleaned.includes("bar")) return "cocktails";
  if (cleaned.includes("cook") || cleaned.includes("culinary") || cleaned.includes("dining")) return "cooking";
  if (cleaned.includes("dinner") || cleaned.includes("restaurant") || cleaned.includes("supper")) return "dinner";
  if (cleaned.includes("brunch") || cleaned.includes("cafe")) return "brunch";
  if (cleaned.includes("pottery") || cleaned.includes("ceramic") || cleaned.includes("art") || cleaned.includes("gallery") || cleaned.includes("studio")) return "cultural";
  if (cleaned.includes("game") || cleaned.includes("trivia") || cleaned.includes("dart") || cleaned.includes("bowl")) return "games";
  if (cleaned.includes("well") || cleaned.includes("yoga") || cleaned.includes("coffee")) return "wellness";
  if (cleaned.includes("padel") || cleaned.includes("climb") || cleaned.includes("fitness") || cleaned.includes("run")) return "physical_activities";
  return null;
}

export function MingleEditorDrawer({
  open,
  mingle,
  venues,
  onClose,
  onSaved,
}: MingleEditorDrawerProps) {
  const isEdit = Boolean(mingle);
  const { config: platformConfig, refresh: refreshPlatformConfig } = usePlatformConfig();

  const [saving, setSaving] = React.useState(false);
  const [heroImageFile, setHeroImageFile] = React.useState<File | null>(null);
  const [bookingFee, setBookingFee] = React.useState<string>("2.00");
  const [intentTags, setIntentTags] = React.useState<string[]>([]);
  const [customTag, setCustomTag] = React.useState("");
  const [femaleTarget, setFemaleTarget] = React.useState<string>("");
  const [maleTarget, setMaleTarget] = React.useState<string>("");
  const [genderTolerance, setGenderTolerance] = React.useState<string>("");

  // Synced editable categories state
  const [addingCategory, setAddingCategory] = React.useState(false);
  const [newCategoryName, setNewCategoryName] = React.useState("");
  const [creatingCategory, setCreatingCategory] = React.useState(false);

  // Track whether admin manually edited auto-populated fields
  const deadlineManuallyEditedRef = React.useRef(false);
  const lastAutoVenueDescRef = React.useRef<string>("");
  const [autoFilledVenueName, setAutoFilledVenueName] = React.useState<string | null>(null);

  const categoryOptions = React.useMemo(() => {
    const list = (platformConfig.categories || []).map((c) => ({
      value: c.slug,
      label: c.label,
    }));
    if (mingle?.experience_type && !list.some((c) => c.value === mingle.experience_type)) {
      list.push({
        value: mingle.experience_type,
        label: mingle.experience_type.replace(/_/g, " "),
      });
    }
    return list;
  }, [platformConfig.categories, mingle?.experience_type]);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    getCommissionSettings()
      .then((res) => {
        if (active && res.settings?.booking_fee) {
          const parsed = Number(res.settings.booking_fee);
          setBookingFee(
            Number.isFinite(parsed) ? parsed.toFixed(2) : String(res.settings.booking_fee)
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open]);

  const [form, setForm] = React.useState({
    title: "",
    venue: "",
    experience_type: "dinner",
    event_date: "",
    start_time: "19:00",
    duration_minutes: 120,
    ticket_price: "35.00",
    capacity: 12,
    min_attendance: 6,
    decision_deadline: "",
    cancellation_cutoff_hours: 48,
    age_min: 25,
    age_max: 45,
    status: "published",
    is_curated: false,
    curated_margin_type: "percent" as "percent" | "fixed",
    curated_margin_value: "20.00",
    booking_fee_enabled: true,
    referral_earn_enabled: true,
    referral_redeem_enabled: true,
    host_attending: true,
    contact_name: "",
    contact_email: "",
    contact_phone: "",
    meeting_point: "",
    arrival_instructions: "",
    description: "",
  });

  const selectedVenue = React.useMemo(
    () => venues.find((v) => v.id === form.venue) || null,
    [venues, form.venue]
  );

  React.useEffect(() => {
    if (!open) return;
    setHeroImageFile(null);
    setCustomTag("");
    setAddingCategory(false);
    setNewCategoryName("");

    if (mingle) {
      deadlineManuallyEditedRef.current = Boolean(mingle.decision_deadline);
      lastAutoVenueDescRef.current = "";
      setAutoFilledVenueName(null);
      setIntentTags(Array.isArray(mingle.intent_tags) ? mingle.intent_tags : []);
      const gt = mingle.gender_target || {};
      const fVal = gt.Female ?? gt.female;
      const mVal = gt.Male ?? gt.male;
      setFemaleTarget(fVal !== undefined && fVal !== null ? String(fVal) : "");
      setMaleTarget(mVal !== undefined && mVal !== null ? String(mVal) : "");
      setGenderTolerance(
        mingle.gender_tolerance != null ? String(mingle.gender_tolerance) : ""
      );

      setForm({
        title: mingle.title || "",
        venue: mingle.venue || "",
        experience_type: mingle.experience_type || "dinner",
        event_date: mingle.event_date || "",
        start_time: (mingle.start_time || "19:00").slice(0, 5),
        duration_minutes: mingle.duration_minutes ?? 120,
        ticket_price: String(mingle.ticket_price ?? "35.00"),
        capacity: mingle.capacity ?? 12,
        min_attendance: mingle.min_attendance ?? 6,
        decision_deadline: mingle.decision_deadline
          ? mingle.decision_deadline.slice(0, 16)
          : computeDefaultCommitmentDeadline(mingle.event_date || ""),
        cancellation_cutoff_hours: mingle.cancellation_cutoff_hours ?? 48,
        age_min: mingle.age_min ?? 25,
        age_max: mingle.age_max ?? 45,
        status: mingle.status || "published",
        is_curated: Boolean(mingle.is_curated),
        curated_margin_type:
          mingle.curated_margin_type === "fixed" ? "fixed" : "percent",
        curated_margin_value:
          mingle.curated_margin_value !== null && mingle.curated_margin_value !== undefined
            ? String(mingle.curated_margin_value)
            : "20.00",
        booking_fee_enabled: mingle.booking_fee_enabled ?? true,
        referral_earn_enabled: mingle.referral_earn_enabled ?? true,
        referral_redeem_enabled: mingle.referral_redeem_enabled ?? true,
        host_attending: Boolean(mingle.host_attending),
        contact_name: mingle.contact_name || "",
        contact_email: mingle.contact_email || "",
        contact_phone: mingle.contact_phone || "",
        meeting_point: mingle.meeting_point || "",
        arrival_instructions: mingle.arrival_instructions || "",
        description: mingle.description || "",
      });
    } else {
      const nextWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
      const initialVenue = venues[0] || null;
      const matchedCat = matchVenueCategorySlug(
        initialVenue?.category,
        platformConfig.categories || []
      );
      const initialDesc = initialVenue?.description || "";

      deadlineManuallyEditedRef.current = false;
      lastAutoVenueDescRef.current = initialDesc;
      setAutoFilledVenueName(initialVenue ? initialVenue.name : null);
      setIntentTags(["Social"]);
      setFemaleTarget("");
      setMaleTarget("");
      setGenderTolerance("");

      setForm({
        title: "",
        venue: initialVenue?.id || "",
        experience_type: matchedCat || "dinner",
        event_date: nextWeek,
        start_time: "19:00",
        duration_minutes: 120,
        ticket_price: "35.00",
        capacity: 12,
        min_attendance: 6,
        decision_deadline: computeDefaultCommitmentDeadline(nextWeek),
        cancellation_cutoff_hours: 48,
        age_min: 25,
        age_max: 45,
        status: "published",
        is_curated: false,
        curated_margin_type: "percent",
        curated_margin_value: "20.00",
        booking_fee_enabled: true,
        referral_earn_enabled: true,
        referral_redeem_enabled: true,
        host_attending: true,
        contact_name: "",
        contact_email: "",
        contact_phone: "",
        meeting_point: "",
        arrival_instructions: "",
        description: initialDesc,
      });
    }
  }, [open, mingle, venues, platformConfig.categories]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleVenueChange = (nextVenueId: string) => {
    const v = venues.find((item) => item.id === nextVenueId);
    if (!v || isEdit) {
      setForm((prev) => ({ ...prev, venue: nextVenueId }));
      return;
    }
    const matchedCat = matchVenueCategorySlug(v.category, platformConfig.categories || []);
    const venueDesc = v.description || "";
    const shouldReplaceDesc =
      !form.description.trim() || form.description === lastAutoVenueDescRef.current;

    lastAutoVenueDescRef.current = venueDesc;
    setAutoFilledVenueName(v.name);
    setForm((prev) => ({
      ...prev,
      venue: nextVenueId,
      experience_type: matchedCat || prev.experience_type,
      description: shouldReplaceDesc ? venueDesc : prev.description,
    }));
  };

  const handleEventDateChange = (nextDate: string) => {
    setForm((prev) => ({
      ...prev,
      event_date: nextDate,
      decision_deadline: deadlineManuallyEditedRef.current
        ? prev.decision_deadline
        : computeDefaultCommitmentDeadline(nextDate),
    }));
  };

  const handleAddCategory = async () => {
    const label = newCategoryName.trim();
    if (!label) return;
    setCreatingCategory(true);
    try {
      const res = await createAdminCategory(label);
      invalidatePlatformConfigCache();
      await refreshPlatformConfig();
      setForm((prev) => ({ ...prev, experience_type: res.category.slug }));
      setNewCategoryName("");
      setAddingCategory(false);
      toast.success(`Category "${res.category.label}" added and synced across Mingler`);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setCreatingCategory(false);
    }
  };

  const toggleIntentTag = (tag: string) => {
    setIntentTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = () => {
    const cleaned = customTag.trim();
    if (!cleaned) return;
    if (!intentTags.includes(cleaned)) {
      setIntentTags((prev) => [...prev, cleaned]);
    }
    setCustomTag("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.venue) {
      toast.error("Please provide a Mingle title and select a Partner Venue.");
      return;
    }

    const genderTargetObj: Record<string, number> = {};
    if (femaleTarget.trim() !== "" && Number.isFinite(Number(femaleTarget))) {
      genderTargetObj.Female = Number(femaleTarget);
    }
    if (maleTarget.trim() !== "" && Number.isFinite(Number(maleTarget))) {
      genderTargetObj.Male = Number(maleTarget);
    }

    setSaving(true);
    try {
      const parsedMargin = Number(form.curated_margin_value);
      const normalizedPayload: Record<string, unknown> = {
        ...form,
        start_time: form.start_time.length === 5 ? `${form.start_time}:00` : form.start_time,
        duration_minutes: Number(form.duration_minutes),
        capacity: Number(form.capacity),
        min_attendance: Number(form.min_attendance),
        cancellation_cutoff_hours: Number(form.cancellation_cutoff_hours),
        age_min: Number(form.age_min),
        age_max: Number(form.age_max),
        decision_deadline: form.decision_deadline
          ? new Date(form.decision_deadline).toISOString()
          : null,
        curated_margin_type: form.curated_margin_type,
        curated_margin_value:
          form.is_curated && Number.isFinite(parsedMargin) ? parsedMargin.toFixed(2) : null,
        intent_tags: intentTags,
        gender_target: Object.keys(genderTargetObj).length > 0 ? genderTargetObj : null,
        gender_tolerance:
          genderTolerance.trim() !== "" ? Number(genderTolerance) : null,
        inherit_venue_image: !isEdit && !heroImageFile,
      };

      let requestBody: FormData | Record<string, unknown> = normalizedPayload;
      if (heroImageFile) {
        const fd = new FormData();
        Object.entries(normalizedPayload).forEach(([key, val]) => {
          if (val === null || val === undefined) return;
          if (typeof val === "object") {
            fd.append(key, JSON.stringify(val));
          } else {
            fd.append(key, typeof val === "boolean" ? (val ? "true" : "false") : String(val));
          }
        });
        fd.append("hero_image", heroImageFile);
        requestBody = fd;
      }

      if (isEdit && mingle) {
        await updateAdminMingle(
          mingle.id,
          requestBody instanceof FormData
            ? requestBody
            : (requestBody as Partial<AdminMingleOperatorItem>)
        );
        toast.success(`Updated Mingle "${form.title}"`);
      } else {
        await createAdminMingle(requestBody);
        toast.success(`Created Mingle "${form.title}"`);
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const contactRequired = form.status === "published" && !form.host_attending;
  const effectivePreviewImage = mingle?.hero_image || (!isEdit ? selectedVenue?.hero_image : null);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-brand-navy/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? "Edit Mingle" : "Create New Mingle"}
    >
      <div className="w-full max-w-2xl bg-[#FBF8F3] h-full flex flex-col shadow-2xl border-l border-brand-navy/15 text-left">
        {/* Top Header */}
        <div className="bg-brand-navy text-brand-ivory px-6 py-4 flex items-center justify-between shrink-0">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-brand-coral">
              Mingler Studio &bull; Mingle Editor
            </p>
            <h2 className="font-heading text-lg font-extrabold">
              {isEdit ? `Edit Mingle: ${mingle?.title}` : "Create New Mingle"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable 4-Step Chunked Form */}
        <form
          id="mingle-editor-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-6 space-y-5"
        >
          {/* 01: Cover Photo (Auto-populated from selected Partner Venue on Create) */}
          <div className="space-y-2">
            <AdminImageUploadField
              label="01 · Mingle Cover Photo"
              helperText={
                !isEdit && !heroImageFile && selectedVenue?.hero_image
                  ? `Pre-populated from ${selectedVenue.name}. Upload a new image to override it for this Mingle.`
                  : "Shown on Mingle cards, /browse, and the Mingle detail page (JPG, PNG, WebP, max 5 MB)."
              }
              existingUrl={effectivePreviewImage}
              file={heroImageFile}
              onChange={setHeroImageFile}
            />
          </div>

          {/* 02: Core Identity & Intent Tags */}
          <div className="rounded-2xl bg-white border border-brand-navy/10 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                02 &middot; Mingle Identity, Venue &amp; Intent
              </h3>
              {!isEdit && autoFilledVenueName && (
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  Pre-filled from {autoFilledVenueName}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="sm:col-span-2 block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Mingle Title *</span>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Candlelit Soho Supper Club"
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Partner Venue *</span>
                <select
                  required
                  value={form.venue}
                  onChange={(e) => handleVenueChange(e.target.value)}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                >
                  <option value="">Select Partner Venue…</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.area})
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-brand-navy">Mingle Category</span>
                  <button
                    type="button"
                    onClick={() => setAddingCategory((prev) => !prev)}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-brand-coral hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    {addingCategory ? "Close" : "New category"}
                  </button>
                </div>
                <select
                  aria-label="Mingle category"
                  value={form.experience_type}
                  onChange={(e) => setForm({ ...form, experience_type: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                >
                  {categoryOptions.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                {addingCategory && (
                  <div className="flex gap-1.5 pt-1">
                    <input
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddCategory();
                        }
                      }}
                      placeholder="e.g. Pottery & Ceramics"
                      className="flex-1 h-8 rounded-lg border border-border px-2.5 text-xs bg-white"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={creatingCategory || !newCategoryName.trim()}
                      onClick={handleAddCategory}
                      className="h-8 rounded-lg bg-brand-coral hover:bg-brand-coral/90 text-white text-[11px] font-bold px-2.5 shrink-0"
                    >
                      {creatingCategory ? "…" : "Add"}
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Multiple Intent / Vibe Tags */}
            <div className="space-y-2 pt-1 border-t border-border/50">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-navy">
                <Tag className="w-3.5 h-3.5 text-brand-coral" />
                <span>Mingle Intent &amp; Vibe Categories (Select multiple or add custom)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...PRESET_INTENT_TAGS, ...intentTags])).map((tag) => {
                  const active = intentTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleIntentTag(tag)}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? "bg-brand-coral text-white border-brand-coral"
                          : "bg-[#FBF8F3] text-brand-navy border-brand-navy/15 hover:border-brand-coral"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {tag}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomTag();
                    }
                  }}
                  placeholder="Add custom intent tag (e.g. Creatives, Wine Lovers)…"
                  className="flex-1 h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addCustomTag}
                  className="h-9 rounded-xl text-xs font-bold shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Add
                </Button>
              </div>
            </div>
          </div>

          {/* 03: Schedule, Pricing, Age Band & Gender Balance */}
          <div className="rounded-2xl bg-white border border-brand-navy/10 p-4 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy">
              03 &middot; Schedule, Pricing, Age Band &amp; Gender Balance
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Mingle Date *</span>
                <input
                  type="date"
                  required
                  value={form.event_date}
                  onChange={(e) => handleEventDateChange(e.target.value)}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-brand-navy">Start Time</span>
                  <input
                    type="time"
                    required
                    value={form.start_time}
                    onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                    className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-brand-navy">Duration (m)</span>
                  <input
                    type="number"
                    min={30}
                    max={480}
                    value={form.duration_minutes}
                    onChange={(e) =>
                      setForm({ ...form, duration_minutes: Number(e.target.value) })
                    }
                    className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Status</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40 uppercase font-semibold"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Ticket Price (£)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.ticket_price}
                  onChange={(e) => setForm({ ...form, ticket_price: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Total Places</span>
                <input
                  type="number"
                  min={2}
                  max={200}
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Min Minglers</span>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={form.min_attendance}
                  onChange={(e) => setForm({ ...form, min_attendance: Number(e.target.value) })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Custom Age Min</span>
                <input
                  type="number"
                  min={18}
                  max={99}
                  value={form.age_min}
                  onChange={(e) => setForm({ ...form, age_min: Number(e.target.value) })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Custom Age Max</span>
                <input
                  type="number"
                  min={18}
                  max={99}
                  value={form.age_max}
                  onChange={(e) => setForm({ ...form, age_max: Number(e.target.value) })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
            </div>

            {/* Optional Gender Balance Controls */}
            <div className="pt-2 border-t border-border/50 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-navy">
                <Users className="w-3.5 h-3.5 text-brand-blue" />
                <span>Gender Balance Caps (optional; leave blank for open mix)</span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-[10px] font-bold text-muted-foreground">
                    Female Target
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    placeholder="e.g. 6"
                    value={femaleTarget}
                    onChange={(e) => setFemaleTarget(e.target.value)}
                    className="w-full h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-bold text-muted-foreground">Male Target</span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    placeholder="e.g. 6"
                    value={maleTarget}
                    onChange={(e) => setMaleTarget(e.target.value)}
                    className="w-full h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] font-bold text-muted-foreground">
                    +/- Tolerance
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    placeholder="e.g. 1"
                    value={genderTolerance}
                    onChange={(e) => setGenderTolerance(e.target.value)}
                    className="w-full h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-border/50 text-xs">
              {(
                [
                  ["is_curated", "mingler Curates (Custom Platform Margin)"],
                  ["booking_fee_enabled", `Charge £${bookingFee} Platform Booking Fee`],
                  ["referral_earn_enabled", "Referral Rewards Earnable"],
                  ["referral_redeem_enabled", "Referral Discounts Redeemable"],
                  ["host_attending", "Mingler Host Attending"],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="flex items-center gap-2 rounded-xl border border-brand-navy/10 px-3 py-2 cursor-pointer hover:bg-[#FBF8F3]"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form[field])}
                    onChange={(e) => setForm({ ...form, [field]: e.target.checked })}
                    className="rounded accent-brand-coral"
                  />
                  <span className="font-semibold text-brand-navy">{label}</span>
                </label>
              ))}
            </div>

            {/* Custom mingler Curates Margin Controls (% or £ per ticket) */}
            {form.is_curated && (
              <div className="rounded-xl border border-brand-coral/25 bg-brand-coral/5 p-3.5 space-y-2.5">
                <p className="text-[11px] font-bold text-brand-navy">
                  mingler Curates Platform Margin
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="inline-flex rounded-xl border border-brand-navy/15 bg-white p-1">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, curated_margin_type: "percent" })}
                      className={`flex-1 rounded-lg py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                        form.curated_margin_type === "percent"
                          ? "bg-brand-navy text-white"
                          : "text-brand-navy/70 hover:text-brand-navy"
                      }`}
                    >
                      Percentage (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, curated_margin_type: "fixed" })}
                      className={`flex-1 rounded-lg py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                        form.curated_margin_type === "fixed"
                          ? "bg-brand-navy text-white"
                          : "text-brand-navy/70 hover:text-brand-navy"
                      }`}
                    >
                      Fixed (£ / ticket)
                    </button>
                  </div>

                  <label className="relative block">
                    <span className="sr-only">Curated margin value</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={form.curated_margin_type === "percent" ? 100 : 1000}
                      value={form.curated_margin_value}
                      onChange={(e) =>
                        setForm({ ...form, curated_margin_value: e.target.value })
                      }
                      placeholder={form.curated_margin_type === "percent" ? "20" : "8.00"}
                      className="w-full h-9 rounded-xl border border-border px-3 pr-10 text-xs font-bold bg-white"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                      {form.curated_margin_type === "percent" ? "%" : "£"}
                    </span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* 04: Deadlines, Arrival & Description */}
          <div className="rounded-2xl bg-white border border-brand-navy/10 p-4 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                04 &middot; Deadlines, Arrival &amp; Description
              </h3>
              {contactRequired && (
                <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-0.5">
                  On-site contact required when publishing without a host
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">
                  Venue Commitment Deadline (defaults to 2 days prior)
                </span>
                <input
                  type="datetime-local"
                  value={form.decision_deadline}
                  onChange={(e) => {
                    deadlineManuallyEditedRef.current = true;
                    setForm({ ...form, decision_deadline: e.target.value });
                  }}
                  className="w-full h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">
                  Cancellation Cutoff (hrs)
                </span>
                <input
                  type="number"
                  min={0}
                  max={336}
                  value={form.cancellation_cutoff_hours}
                  onChange={(e) =>
                    setForm({ ...form, cancellation_cutoff_hours: Number(e.target.value) })
                  }
                  className="w-full h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required={contactRequired}
                placeholder={contactRequired ? "On-site contact name *" : "On-site contact name"}
                value={form.contact_name}
                onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
              />
              <input
                type="email"
                required={contactRequired}
                placeholder={contactRequired ? "Contact email *" : "Contact email"}
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
              />
              <input
                required={contactRequired}
                placeholder={contactRequired ? "Contact phone *" : "Contact phone"}
                value={form.contact_phone}
                onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
              />
            </div>

            <input
              placeholder="Meeting point (e.g. Private Dining Room, Lower Ground)"
              value={form.meeting_point}
              onChange={(e) => setForm({ ...form, meeting_point: e.target.value })}
              className="w-full h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
            />
            <textarea
              rows={2}
              placeholder="Arrival instructions for confirmed Minglers…"
              value={form.arrival_instructions}
              onChange={(e) => setForm({ ...form, arrival_instructions: e.target.value })}
              className="w-full rounded-xl border border-border p-3 text-xs bg-[#FBF8F3]/40"
            />
            <textarea
              rows={3}
              placeholder="Public Mingle description…"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-border p-3 text-xs bg-[#FBF8F3]/40"
            />
          </div>
        </form>

        {/* Sticky Bottom Action Bar */}
        <div className="bg-white border-t border-brand-navy/10 px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-muted-foreground">
            {intentTags.length > 0 ? `Tags: ${intentTags.join(", ")}` : "No intent tags selected"}
          </span>
          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" onClick={onClose} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              type="submit"
              form="mingle-editor-form"
              disabled={saving}
              className="rounded-xl bg-brand-coral hover:bg-brand-coral/90 text-white text-xs font-bold px-5"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5 mr-1.5" />
              )}
              {isEdit ? "Save Mingle" : "Create Mingle"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
