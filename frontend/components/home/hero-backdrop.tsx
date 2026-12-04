import * as React from "react";
import Image from "next/image";

/**
 * Full-bleed atmospheric London photography behind the navy hero,
 * blended into brand navy so statement typography stays crisp and legible.
 */
export function HeroBackdrop() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      <Image
        src="/images/mingles/bonbon-nottinghill.jpg"
        alt=""
        fill
        priority
        fetchPriority="high"
        className="h-full w-full object-cover object-center opacity-55 scale-[1.02]"
        sizes="100vw"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-brand-navy via-brand-navy/85 to-brand-navy/35" />
      <div className="absolute inset-0 bg-gradient-to-t from-brand-navy via-brand-navy/25 to-brand-navy/60" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(255,92,98,0.22),_transparent_55%)]" />
    </div>
  );
}
