"use client";

import * as React from "react";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  itemName: string;
  description: string;
  cascadeLabel?: string;
  cascadeChecked?: boolean;
  onCascadeChange?: (checked: boolean) => void;
  submitting: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmDeleteModal({
  open,
  title,
  itemName,
  description,
  cascadeLabel,
  cascadeChecked = false,
  onCascadeChange,
  submitting,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-navy/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
    >
      <div className="w-full max-w-md rounded-3xl bg-white border border-brand-navy/10 shadow-2xl overflow-hidden text-left">
        <div className="bg-brand-navy px-6 py-5 text-brand-ivory flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="confirm-delete-title"
              className="font-heading text-lg font-extrabold tracking-tight"
            >
              {title}
            </h2>
            <p className="text-xs text-brand-ivory/75 truncate mt-0.5">{itemName}</p>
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

        <div className="p-6 space-y-4">
          <div className="rounded-2xl bg-[#FBF8F3] border border-brand-navy/10 p-4 flex items-start gap-3 text-xs text-brand-navy/85 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-brand-coral shrink-0 mt-0.5" />
            <span>{description}</span>
          </div>

          {cascadeLabel && onCascadeChange && (
            <label className="flex items-start gap-3 rounded-2xl border border-brand-coral/30 bg-brand-coral/5 p-3.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cascadeChecked}
                disabled={submitting}
                onChange={(e) => onCascadeChange(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-brand-coral accent-brand-coral cursor-pointer"
              />
              <span className="text-xs font-semibold text-brand-navy leading-relaxed">
                {cascadeLabel}
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-brand-navy/10">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border-brand-navy/20 text-brand-navy text-xs font-bold h-10 px-4"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={submitting || (Boolean(cascadeLabel) && !cascadeChecked)}
              onClick={onConfirm}
              className="rounded-xl bg-brand-coral hover:bg-brand-coral/90 text-white text-xs font-bold h-10 px-5 shadow-sm shadow-brand-coral/25"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Deleting…
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                  Delete Permanently
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
