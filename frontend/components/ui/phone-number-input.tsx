"use client";

import * as React from "react";

export interface CountryDialOption {
  code: string;
  iso: string;
  label: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { code: "+44", iso: "GB", label: "UK (+44)" },
  { code: "+1", iso: "US", label: "US / Canada (+1)" },
  { code: "+353", iso: "IE", label: "Ireland (+353)" },
  { code: "+33", iso: "FR", label: "France (+33)" },
  { code: "+34", iso: "ES", label: "Spain (+34)" },
  { code: "+39", iso: "IT", label: "Italy (+39)" },
  { code: "+49", iso: "DE", label: "Germany (+49)" },
  { code: "+31", iso: "NL", label: "Netherlands (+31)" },
  { code: "+32", iso: "BE", label: "Belgium (+32)" },
  { code: "+41", iso: "CH", label: "Switzerland (+41)" },
  { code: "+46", iso: "SE", label: "Sweden (+46)" },
  { code: "+47", iso: "NO", label: "Norway (+47)" },
  { code: "+45", iso: "DK", label: "Denmark (+45)" },
  { code: "+351", iso: "PT", label: "Portugal (+351)" },
  { code: "+48", iso: "PL", label: "Poland (+48)" },
  { code: "+61", iso: "AU", label: "Australia (+61)" },
  { code: "+64", iso: "NZ", label: "New Zealand (+64)" },
  { code: "+65", iso: "SG", label: "Singapore (+65)" },
  { code: "+91", iso: "IN", label: "India (+91)" },
  { code: "+971", iso: "AE", label: "UAE (+971)" },
  { code: "+880", iso: "BD", label: "Bangladesh (+880)" },
];

// Sort longest dial code first so +353 matches before +3
const CODES_BY_LENGTH = [...COUNTRY_DIAL_OPTIONS].sort(
  (a, b) => b.code.length - a.code.length
);

export function splitE164Phone(value: string): { dialCode: string; nationalNumber: string } {
  const cleaned = (value || "").replace(/[\s\-()]/g, "");
  if (!cleaned) {
    return { dialCode: "+44", nationalNumber: "" };
  }
  for (const opt of CODES_BY_LENGTH) {
    if (cleaned.startsWith(opt.code)) {
      return {
        dialCode: opt.code,
        nationalNumber: cleaned.slice(opt.code.length),
      };
    }
  }
  if (cleaned.startsWith("+")) {
    return { dialCode: "+44", nationalNumber: cleaned.replace(/^\+/, "") };
  }
  return { dialCode: "+44", nationalNumber: cleaned };
}

export function composeE164Phone(dialCode: string, nationalNumber: string): string {
  const digits = (nationalNumber || "").replace(/[^\d]/g, "").replace(/^0+/, "");
  if (!digits) return "";
  return `${dialCode}${digits}`;
}

interface PhoneNumberInputProps {
  value: string;
  onChange: (e164Value: string) => void;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function PhoneNumberInput({
  value,
  onChange,
  id,
  placeholder = "7700 900123",
  disabled = false,
  ariaLabel = "Mobile number",
  className = "",
}: PhoneNumberInputProps) {
  const parsed = React.useMemo(() => splitE164Phone(value), [value]);
  const [dialCode, setDialCode] = React.useState(parsed.dialCode);
  const [localNum, setLocalNum] = React.useState(parsed.nationalNumber);

  React.useEffect(() => {
    const next = splitE164Phone(value);
    if (next.nationalNumber || value) {
      setDialCode(next.dialCode);
      setLocalNum(next.nationalNumber);
    }
  }, [value]);

  const handleDialChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextCode = e.target.value;
    setDialCode(nextCode);
    onChange(composeE164Phone(nextCode, localNum));
  };

  const handleLocalChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // If user pastes a full +XX... number, auto-detect country code
    if (raw.trim().startsWith("+")) {
      const pasted = splitE164Phone(raw);
      setDialCode(pasted.dialCode);
      setLocalNum(pasted.nationalNumber);
      onChange(composeE164Phone(pasted.dialCode, pasted.nationalNumber));
      return;
    }
    setLocalNum(raw);
    onChange(composeE164Phone(dialCode, raw));
  };

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <select
        aria-label="Country calling code"
        value={dialCode}
        onChange={handleDialChange}
        disabled={disabled}
        className="h-10 rounded-xl border border-input bg-white px-2.5 text-xs font-semibold text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-coral cursor-pointer shrink-0 max-w-[138px]"
      >
        {COUNTRY_DIAL_OPTIONS.map((opt) => (
          <option key={opt.code} value={opt.code}>
            {opt.label}
          </option>
        ))}
      </select>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        aria-label={ariaLabel}
        value={localNum}
        onChange={handleLocalChange}
        placeholder={placeholder}
        disabled={disabled}
        className="flex h-10 w-full rounded-xl border border-input bg-white px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-coral disabled:cursor-not-allowed disabled:opacity-50"
      />
    </div>
  );
}
