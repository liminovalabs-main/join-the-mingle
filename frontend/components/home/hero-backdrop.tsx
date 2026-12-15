"use client";

import * as React from "react";
import Image from "next/image";

/**
 * Responsive silent looping hero film backdrop (dedicated landscape desktop MP4
 * and portrait mobile MP4) with a bright, welcoming scrim that keeps hero typography legible.
 */
export function HeroBackdrop() {
  const [viewport, setViewport] = React.useState<"desktop" | "mobile" | "unknown">("unknown");
  const [reducedMotion, setReducedMotion] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;

    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktopMq = window.matchMedia("(min-width: 768px)");

    const sync = () => {
      setReducedMotion(motionMq.matches);
      setViewport(desktopMq.matches ? "desktop" : "mobile");
    };

    sync();
    motionMq.addEventListener?.("change", sync);
    desktopMq.addEventListener?.("change", sync);
    return () => {
      motionMq.removeEventListener?.("change", sync);
      desktopMq.removeEventListener?.("change", sync);
    };
  }, []);

  const videoSrc =
    viewport === "mobile"
      ? "/videos/mingler-hero-mobile.mp4"
      : "/videos/mingler-hero-desktop.mp4";

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      {/* Static poster fallback for SSR, reduced motion, and initial video frame */}
      <Image
        src="/images/hero-video-poster.jpg"
        alt=""
        fill
        priority
        fetchPriority="high"
        className="h-full w-full object-cover object-center opacity-90 scale-[1.01]"
        sizes="100vw"
      />

      {!reducedMotion && viewport !== "unknown" && (
        <video
          key={videoSrc}
          src={videoSrc}
          poster="/images/hero-video-poster.jpg"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-95"
        />
      )}

      {/* Bright, lighter readability scrim so the colorful film shines through */}
      <div className="absolute inset-0 bg-gradient-to-r from-brand-navy/68 via-brand-navy/32 to-brand-navy/10" />
      <div className="absolute inset-0 bg-gradient-to-t from-brand-navy/45 via-transparent to-brand-navy/25" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(255,92,98,0.18),_transparent_55%)]" />
    </div>
  );
}
