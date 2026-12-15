"use client";

import * as React from "react";
import { Loader2, Plus, Save, X } from "lucide-react";
import { toast } from "sonner";
import { AdminVenueItem } from "@/types/admin";
import {
  createAdminCategory,
  createAdminVenue,
  updateAdminVenue,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import {
  invalidatePlatformConfigCache,
  usePlatformConfig,
} from "@/hooks/use-platform-config";
import { AdminImageUploadField } from "@/components/admin/operator/admin-image-upload-field";
import { Button } from "@/components/ui/button";

interface VenueEditorDrawerProps {
  open: boolean;
  venue: AdminVenueItem | null;
  onClose: () => void;
  onSaved: () => void;
}

export function VenueEditorDrawer({
  open,
  venue,
  onClose,
  onSaved,
}: VenueEditorDrawerProps) {
  const isEdit = Boolean(venue);
  const { config: platformConfig, refresh: refreshPlatformConfig } = usePlatformConfig();
  const [saving, setSaving] = React.useState(false);
  const [heroImageFile, setHeroImageFile] = React.useState<File | null>(null);
  const [addingCategory, setAddingCategory] = React.useState(false);
  const [newCategoryName, setNewCategoryName] = React.useState("");
  const [creatingCategory, setCreatingCategory] = React.useState(false);

  const [form, setForm] = React.useState({
    name: "",
    category: "Arts & Culture",
    area: "Soho",
    address: "",
    postcode: "",
    commission_rate: "10.0",
    status: "approved",
    description: "",
  });

  const categoryLabels = React.useMemo(() => {
    const labels = (platformConfig.categories || []).map((c) => c.label);
    if (form.category && !labels.includes(form.category)) {
      labels.push(form.category);
    }
    return Array.from(new Set(labels));
  }, [platformConfig.categories, form.category]);

  React.useEffect(() => {
    if (!open) return;
    setHeroImageFile(null);
    setAddingCategory(false);
    setNewCategoryName("");
    if (venue) {
      setForm({
        name: venue.name || "",
        category: venue.category || "Arts & Culture",
        area: venue.area || "",
        address: venue.address || "",
        postcode: venue.postcode || "",
        commission_rate: String(venue.commission_rate ?? 10),
        status: venue.status || "approved",
        description: venue.description || "",
      });
    } else {
      setForm({
        name: "",
        category: platformConfig.categories?.[0]?.label || "Arts & Culture",
        area: "Soho",
        address: "",
        postcode: "",
        commission_rate: "10.0",
        status: "approved",
        description: "",
      });
    }
  }, [open, venue, platformConfig.categories]);

  if (!open) return null;

  const handleAddCategory = async () => {
    const label = newCategoryName.trim();
    if (!label) return;
    setCreatingCategory(true);
    try {
      const res = await createAdminCategory(label);
      invalidatePlatformConfigCache();
      await refreshPlatformConfig();
      setForm((prev) => ({ ...prev, category: res.category.label }));
      setNewCategoryName("");
      setAddingCategory(false);
      toast.success(`Category "${res.category.label}" added and synced across Mingler`);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setCreatingCategory(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Venue name is required.");
      return;
    }
    setSaving(true);
    try {
      const normalized = {
        ...form,
        commission_rate: Number(form.commission_rate),
      };

      let requestBody: FormData | Record<string, unknown> = normalized;
      if (heroImageFile) {
        const fd = new FormData();
        Object.entries(normalized).forEach(([key, val]) => {
          if (val === null || val === undefined) return;
          fd.append(key, String(val));
        });
        fd.append("hero_image", heroImageFile);
        requestBody = fd;
      }

      if (isEdit && venue) {
        await updateAdminVenue(venue.id, requestBody);
        toast.success(`Updated partner venue "${form.name}"`);
      } else {
        await createAdminVenue(requestBody);
        toast.success(`Created partner venue "${form.name}"`);
      }
      invalidatePlatformConfigCache();
      onSaved();
      onClose();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-brand-navy/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? "Edit Partner Venue" : "Add Partner Venue"}
    >
      <div className="w-full max-w-lg bg-[#FBF8F3] h-full flex flex-col shadow-2xl border-l border-brand-navy/15 text-left">
        <div className="bg-brand-navy text-brand-ivory px-6 py-4 flex items-center justify-between shrink-0">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-brand-coral">
              Partner Venue Registry
            </p>
            <h2 className="font-heading text-lg font-extrabold">
              {isEdit ? `Edit: ${venue?.name}` : "Add Partner Venue"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close venue editor"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* Venue Cover Photo Upload */}
          <AdminImageUploadField
            label="Venue Cover Photo"
            helperText="Shown on Partner Venue cards and auto-populated when creating Mingles for this venue (JPG, PNG, or WebP, max 5 MB)."
            existingUrl={venue?.hero_image}
            file={heroImageFile}
            onChange={setHeroImageFile}
          />

          <div className="rounded-2xl bg-white border border-brand-navy/10 p-4 space-y-3.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-navy">Venue Name *</span>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-brand-navy">Category</span>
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
                  aria-label="Venue category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40 font-medium"
                >
                  {categoryLabels.map((label) => (
                    <option key={label} value={label}>
                      {label}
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

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">London Area</span>
                <input
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                  placeholder="e.g. Battersea Power Station"
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="col-span-2 block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Street Address</span>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Postcode</span>
                <input
                  value={form.postcode}
                  onChange={(e) => setForm({ ...form, postcode: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">
                  Commission Rate (%)
                </span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={50}
                  value={form.commission_rate}
                  onChange={(e) => setForm({ ...form, commission_rate: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">Status</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40 uppercase font-semibold"
                >
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-brand-navy">Description</span>
              <textarea
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-xl border border-border p-3 text-xs bg-[#FBF8F3]/40"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" onClick={onClose} className="rounded-xl text-xs">
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-brand-coral hover:bg-brand-coral/90 text-white text-xs font-bold px-5"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5 mr-1.5" />
              )}
              {isEdit ? "Save Venue" : "Create Venue"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
