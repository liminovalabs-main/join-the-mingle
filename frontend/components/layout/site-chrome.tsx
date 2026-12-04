"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { CookieBanner } from "@/components/layout/cookie-banner";
import { PendingFeedbackBanner } from "@/components/layout/pending-feedback-banner";

function SiteChromeInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAdminConsole = pathname === "/admin" || pathname?.startsWith("/admin/");

  if (isAdminConsole) {
    return <>{children}</>;
  }

  return (
    <>
      <Navbar />
      <PendingFeedbackBanner />
      <main className="flex-1 flex flex-col">{children}</main>
      <Footer />
      <CookieBanner />
    </>
  );
}

/**
 * Separates the consumer website chrome (Navbar, promo bar, Footer, CookieBanner)
 * from the standalone Mingler Admin Console (/admin/*).
 */
export function SiteChrome({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense fallback={<main className="flex-1 flex flex-col">{children}</main>}>
      <SiteChromeInner>{children}</SiteChromeInner>
    </React.Suspense>
  );
}
