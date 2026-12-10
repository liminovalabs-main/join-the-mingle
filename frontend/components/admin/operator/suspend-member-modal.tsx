"use client";

import * as React from "react";
import { AlertTriangle, CalendarClock, Loader2, Mail, ShieldAlert, X } from "lucide-react";
import { AdminUserSummary } from "@/types/admin";
import { Button } from "@/components/ui/button";

const PRESET_DAYS = [3, 5, 7, 10, 14, 30] as const;

interface SuspendMemberModalProps {
  member: AdminUserSummary | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    duration_days?: number;
    permanent: boolean;
    reason: string;
  }) => Promise<void>;
}

export function SuspendMemberModal({
  member,
  submitting,
  onClose,
  onConfirm,
}: SuspendMemberModalProps) {
  const [days, setDays] = React.useState<number>(7);
  const [permanent, setPermanent] = React.useState<boolean>(false);
  const [reason, setReason] = React.useState<string>("");

  React.useEffect(() => {
    if (member) {
      setDays(7);
      setPermanent(false);
      setReason("");
    }
  }, [member]);

  const validDays = Number.isFinite(days) && days >= 1 && days <= 365 ? Math.floor(days) : 0;
  const canSubmit = !submitting && reason.trim().length > 0 && (permanent || validDays >= 1);

  const endDateLabel = React.useMemo(() => {
    if (permanent || validDays < 1) return "";
    const d = new Date();
    d.setDate(d.getDate() + validDays);
    return d.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }, [permanent, validDays]);

  if (!member) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    await onConfirm({
      duration_days: permanent ? undefined : validDays,
      permanent,
      reason: reason.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-navy/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="suspend-member-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white border border-brand-navy/10 shadow-2xl overflow-hidden text-left">
        {/* Header */}
        <div className="bg-brand-navy px-6 py-5 text-brand-ivory flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-brand-coral">
              <ShieldAlert className="w-3.5 h-3.5" />
              Member Moderation
            </div>
            <h2
              id="suspend-member-title"
              className="font-heading text-lg sm:text-xl font-extrabold tracking-tight mt-0.5 truncate"
            >
              Suspend {member.display_name || member.email}
            </h2>
            <p className="text-xs text-brand-ivory/70 truncate mt-0.5">{member.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="rounded-xl p-1.5 text-brand-ivory/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* 01: Duration in days */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="suspend-days-input"
                className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-navy"
              >
                <CalendarClock className="w-3.5 h-3.5 text-brand-coral" />
                Suspend for how many days?
              </label>
              {!permanent && endDateLabel && (
                <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  Until {endDateLabel}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {PRESET_DAYS.map((preset) => {
                const selected = !permanent && days === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={permanent || submitting}
                    onClick={() => setDays(preset)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected
                        ? "bg-brand-navy text-white border-brand-navy shadow-xs"
                        : "bg-[#FBF8F3] text-brand-navy border-brand-navy/15 hover:border-brand-navy/40"
                    }`}
                  >
                    {preset} days
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="suspend-days-input"
                type="number"
                min={1}
                max={365}
                disabled={permanent || submitting}
                value={permanent ? "" : days || ""}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setDays(Number.isNaN(v) ? 0 : v);
                }}
                placeholder="Custom days (1–365)"
                className="w-40 h-9 rounded-xl border border-brand-navy/20 px-3 text-xs font-semibold text-brand-navy bg-white disabled:bg-gray-100 disabled:text-gray-400"
              />
              <span className="text-xs text-muted-foreground">
                days (auto-reactivates after expiry)
              </span>
            </div>
          </div>

          {/* 02: Permanent checkbox */}
          <label className="flex items-start gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/50 p-3.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={permanent}
              disabled={submitting}
              onChange={(e) => setPermanent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-rose-400 accent-brand-coral cursor-pointer"
            />
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-rose-900">Suspend permanently</div>
              <p className="text-[11px] text-rose-800/80 leading-relaxed">
                Member will remain suspended indefinitely until an admin manually reactivates their
                account. Upcoming active bookings and waitlists will be cancelled.
              </p>
            </div>
          </label>

          {/* 03: Mandatory message emailed to the member */}
          <div className="space-y-1.5">
            <label
              htmlFor="suspend-reason-textarea"
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-navy"
            >
              <Mail className="w-3.5 h-3.5 text-brand-coral" />
              Message to send to member <span className="text-brand-coral">*</span>
            </label>
            <textarea
              id="suspend-reason-textarea"
              required
              rows={4}
              disabled={submitting}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this account is being suspended (this message is emailed directly to the member and logged in the Admin Audit Log)…"
              className="w-full rounded-2xl border border-brand-navy/20 p-3 text-xs leading-relaxed text-brand-navy bg-[#FBF8F3]/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-coral/30"
            />
          </div>

          {/* Live impact preview */}
          <div className="rounded-xl bg-[#FBF8F3] border border-brand-navy/10 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-brand-navy/80">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {permanent ? (
                <>
                  Will <strong>permanently suspend</strong>{" "}
                  <strong>{member.display_name || member.email}</strong> and email your message to{" "}
                  <span className="font-mono">{member.email}</span>.
                </>
              ) : validDays >= 1 ? (
                <>
                  Will suspend <strong>{member.display_name || member.email}</strong> for{" "}
                  <strong>
                    {validDays} {validDays === 1 ? "day" : "days"}
                  </strong>{" "}
                  (until <strong>{endDateLabel}</strong>) and email your message to{" "}
                  <span className="font-mono">{member.email}</span>.
                </>
              ) : (
                <>Enter a valid number of days (1–365) or tick Suspend permanently.</>
              )}
            </span>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-1 border-t border-brand-navy/10">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl text-xs font-bold h-10 px-4"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!canSubmit}
              className={`rounded-xl text-xs font-bold h-10 px-5 text-white ${
                permanent
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-amber-600 hover:bg-amber-700"
              }`}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Sending…
                </>
              ) : permanent ? (
                "Suspend Permanently & Notify"
              ) : (
                `Suspend for ${validDays || "…"} ${validDays === 1 ? "Day" : "Days"} & Notify`
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
