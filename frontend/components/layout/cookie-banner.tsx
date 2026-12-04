"use client";

import * as React from "react";
import Link from "next/link";

const CONSENT_STORAGE_KEY = "mingler_cookie_consent_v1";

export type CookieConsentChoice = "accepted" | "rejected" | null;

export function CookieBanner() {
  const [consent, setConsent] = React.useState<CookieConsentChoice>("accepted");

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const stored = window.localStorage.getItem(CONSENT_STORAGE_KEY);
        if (stored === "accepted" || stored === "rejected") {
          setConsent(stored);
        } else {
          setConsent(null);
        }
      } catch {
        setConsent(null);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const handleChoice = (choice: "accepted" | "rejected") => {
    setConsent(choice);
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, choice);
      window.dispatchEvent(new CustomEvent("mingler:cookie-consent", { detail: choice }));
    } catch {
      // ignore storage errors in private browsing
    }
  };

  if (consent !== null) {
    return null;
  }

  return (
    <aside
      role="region"
      aria-label="Cookie preferences"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-3xl rounded-2xl border border-brand-ivory/15 bg-brand-navy/95 p-5 text-brand-ivory shadow-2xl backdrop-blur-md"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-xs leading-relaxed text-brand-ivory/80">
          <p className="font-semibold text-brand-ivory text-sm">
            Your privacy on mingler
          </p>
          <p>
            We use essential cookies to keep you signed in and secure. Optional analytics cookies
            are only enabled if you accept. Read our{" "}
            <Link href="/cookies" className="underline hover:text-brand-coral">
              Cookie Policy
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="underline hover:text-brand-coral">
              Privacy Policy
            </Link>
            .
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleChoice("rejected")}
            className="rounded-full border border-brand-ivory/30 px-4 py-2 text-xs font-bold uppercase tracking-wider text-brand-ivory hover:bg-brand-ivory/10 transition-colors"
          >
            Reject optional
          </button>
          <button
            type="button"
            onClick={() => handleChoice("accepted")}
            className="rounded-full bg-brand-coral px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-brand-coral/90 transition-colors"
          >
            Accept all
          </button>
        </div>
      </div>
    </aside>
  );
}
