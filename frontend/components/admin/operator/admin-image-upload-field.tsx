"use client";

import * as React from "react";
import { ImagePlus, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { resolveMediaUrl } from "@/lib/media";

interface AdminImageUploadFieldProps {
  label: string;
  helperText?: string;
  existingUrl?: string | null;
  file: File | null;
  onChange: (file: File | null) => void;
}

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function AdminImageUploadField({
  label,
  helperText = "Recommended 16:9 landscape photo (JPG, PNG, or WebP, max 5 MB).",
  existingUrl,
  file,
  onChange,
}: AdminImageUploadFieldProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [dragOver, setDragOver] = React.useState(false);

  React.useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(file);
    setPreviewUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [file]);

  const resolvedExisting = existingUrl ? resolveMediaUrl(existingUrl) : null;
  const activePreview = previewUrl || resolvedExisting;

  const handleFile = (chosen: File | undefined | null) => {
    if (!chosen) return;
    if (!ACCEPTED_TYPES.includes(chosen.type)) {
      toast.error("Please choose a JPG, PNG, or WebP image.");
      return;
    }
    if (chosen.size > MAX_BYTES) {
      toast.error("Image must be 5 MB or smaller.");
      return;
    }
    onChange(chosen);
  };

  return (
    <div className="rounded-2xl bg-white border border-brand-navy/10 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy">
            {label}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">{helperText}</p>
        </div>
        {file && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => handleFile(e.target.files?.[0])}
        className="sr-only"
      />

      {activePreview ? (
        <div className="relative rounded-xl overflow-hidden border border-brand-navy/15 bg-[#FBF8F3] group">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activePreview}
            alt={label}
            className="w-full h-44 object-cover"
          />
          <div className="absolute inset-0 bg-brand-navy/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-brand-navy shadow-md hover:bg-brand-ivory cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5 text-brand-coral" />
              Replace Photo
            </button>
          </div>
          {file && (
            <div className="px-3 py-1.5 bg-brand-navy text-brand-ivory text-[11px] font-medium flex items-center justify-between">
              <span className="truncate">{file.name}</span>
              <span className="text-brand-coral font-bold shrink-0 ml-2">
                {(file.size / 1024 / 1024).toFixed(2)} MB
              </span>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`w-full rounded-xl border-2 border-dashed p-6 flex flex-col items-center justify-center gap-2 text-center transition-colors cursor-pointer ${
            dragOver
              ? "border-brand-coral bg-brand-coral/5"
              : "border-brand-navy/20 bg-[#FBF8F3]/60 hover:border-brand-coral/60"
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-brand-navy/10 text-brand-navy flex items-center justify-center">
            <ImagePlus className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-brand-navy">
              Click to upload or drag &amp; drop a cover photo
            </p>
            <p className="text-[11px] text-muted-foreground">
              JPG, PNG, or WebP &bull; up to 5 MB
            </p>
          </div>
        </button>
      )}
    </div>
  );
}
