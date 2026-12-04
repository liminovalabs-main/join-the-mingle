"use client";

import Link from "next/link";
import { MinglerLogo } from "@/components/brand/mingler-logo";

export function Footer() {
  return (
    <footer className="bg-brand-navy text-brand-ivory border-t border-brand-ivory/10">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div>
            <MinglerLogo useImage size="text-xl" />
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.3em] text-brand-ivory/50">
              The Physical Social Network
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-x-6 gap-y-3 text-xs text-brand-ivory/70"
          >
            <Link href="/browse" className="hover:text-brand-ivory transition-colors">
              Browse mingles
            </Link>
            <Link href="/how-it-works" className="hover:text-brand-ivory transition-colors">
              How it works
            </Link>
            <Link href="/about" className="hover:text-brand-ivory transition-colors">
              About us
            </Link>
            <Link href="/safety" className="hover:text-brand-ivory transition-colors">
              Safety
            </Link>
            <Link href="/faq" className="hover:text-brand-ivory transition-colors">
              FAQ
            </Link>
            <Link href="/partner" className="hover:text-brand-ivory transition-colors">
              Partner with us
            </Link>
          </nav>
        </div>

        <div className="flex flex-col gap-3 border-t border-brand-ivory/10 pt-6 text-xs text-brand-ivory/50 sm:flex-row sm:items-center sm:justify-between">
          <p>Great things to do. New people to do them with. &mdash; London</p>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/terms" className="hover:text-brand-ivory transition-colors">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-brand-ivory transition-colors">
              Privacy
            </Link>
            <Link href="/cookies" className="hover:text-brand-ivory transition-colors">
              Cookies
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
