"use client";

import React, { useState } from "react";
import { Flag, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { submitSafetyReport } from "@/lib/api/interactions";
import { SafetyReportReason } from "@/types/friend";

const REPORT_REASONS: Array<{ label: string; value: SafetyReportReason }> = [
  { label: "Safety concern", value: "safety_concern" },
  { label: "Inappropriate behaviour", value: "inappropriate_behaviour" },
  { label: "Harassment or unwanted advances", value: "harassment" },
  { label: "Inaccurate profile", value: "inaccurate_profile" },
  { label: "Other", value: "other" },
];

interface ReportDialogProps {
  profileId?: string;
  profileName?: string;
  mingleId?: string;
  defaultReason?: SafetyReportReason | string;
  title?: string;
  description?: string;
  label?: string;
  onReported?: () => void;
}

function normalizeReportReason(raw?: string): SafetyReportReason {
  if (
    raw === "harassment" ||
    raw === "inappropriate_behaviour" ||
    raw === "safety_concern" ||
    raw === "inaccurate_profile" ||
    raw === "other"
  ) {
    return raw;
  }
  const lower = (raw || "").toLowerCase();
  if (lower.includes("inappropriate")) return "inappropriate_behaviour";
  if (lower.includes("harass")) return "harassment";
  if (lower.includes("inaccurate")) return "inaccurate_profile";
  if (lower.includes("other")) return "other";
  return "safety_concern";
}

export function ReportDialog({
  profileId,
  profileName,
  mingleId,
  defaultReason = "safety_concern",
  title,
  description,
  label = "Report a concern",
  onReported,
}: ReportDialogProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<SafetyReportReason>(() =>
    normalizeReportReason(defaultReason)
  );
  const [details, setDetails] = useState("");
  const [alsoDisconnect, setAlsoDisconnect] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (profileId && typeof submitSafetyReport === "function") {
        await submitSafetyReport({
          reported_profile_id: profileId,
          mingle_id: mingleId,
          reason,
          details: details.trim() || "Confidential member safety report.",
          also_disconnect: alsoDisconnect,
        });
      }
      toast.success("Report submitted confidentially. Our London team will review it.");
      setOpen(false);
      setDetails("");
      onReported?.();
    } catch {
      toast.error("Could not submit report. Please try again or email hello@mingler.co.uk.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const dialogTitle =
    title || (profileName ? `Report a concern about ${profileName}` : "Report a concern");
  const dialogDescription =
    description ||
    "This report goes confidentially to mingler's safety team. The other member is never notified.";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-brand-coral cursor-pointer"
        >
          <Flag className="w-3 h-3" />
          <span>{label}</span>
        </button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md rounded-3xl bg-white p-6 shadow-xl border border-border/80">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg font-bold text-brand-navy">
            {dialogTitle}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            {dialogDescription}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div>
            <label className="block text-xs font-bold text-brand-navy mb-1.5 uppercase tracking-wider">
              Reason
            </label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as SafetyReportReason)}
              className="w-full rounded-xl border border-border/70 bg-brand-ivory/20 px-3.5 py-2.5 text-xs text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-coral/40"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-brand-navy mb-1.5 uppercase tracking-wider">
              Details (confidential)
            </label>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={3}
              placeholder="Share any context that helps our team investigate…"
              className="w-full resize-none rounded-xl border border-border/70 bg-brand-ivory/20 px-3.5 py-2.5 text-xs text-brand-navy placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-brand-coral/40"
            />
          </div>

          {profileId && (
            <label className="flex items-center gap-2 text-xs text-brand-navy/80 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoDisconnect}
                onChange={(e) => setAlsoDisconnect(e.target.checked)}
                className="rounded accent-brand-coral"
              />
              <span>Silently disconnect so we no longer share bookings or invitations</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              className="rounded-full text-xs font-semibold px-4 h-9"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="rounded-full bg-brand-coral text-white hover:bg-brand-coral/90 text-xs font-semibold px-5 h-9"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                  Sending…
                </>
              ) : (
                "Send Report"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
