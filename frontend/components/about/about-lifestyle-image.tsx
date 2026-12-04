import * as React from "react";
import Image from "next/image";

/**
 * Full-bleed authentic London studio photography header for the About page.
 */
export function AboutLifestyleImage() {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden bg-brand-navy sm:aspect-[21/9]">
      <Image
        src="/images/mingles/art-play-chelsea.jpg"
        alt="Minglers laughing together while painting at a London art studio"
        fill
        priority
        fetchPriority="high"
        className="h-full w-full object-cover object-center opacity-75"
        sizes="100vw"
      />
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-t from-brand-navy via-brand-navy/55 to-brand-navy/20"
      />
      <div
        aria-hidden
        className="absolute inset-0 bg-gradient-to-r from-brand-navy/80 via-brand-navy/35 to-transparent"
      />

      <div className="absolute inset-x-0 bottom-0">
        <div className="mx-auto max-w-6xl px-5 pb-8 md:pb-14 space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-brand-coral">
            Real London experiences, designed for genuine conversation.
          </p>
          <h1 className="max-w-3xl font-heading text-3xl font-extrabold leading-[1.05] tracking-tight text-brand-ivory sm:text-5xl md:text-6xl">
            Life is better when we do more together<span className="text-brand-coral">.</span>
          </h1>
          <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-brand-ivory/85">
            We believe that some of life&rsquo;s best moments happen when we step outside our usual
            routines, try something new and meet people along the way. Not another social network
            that keeps you looking at your phone, but one that gives you a reason to put it down.
          </p>
        </div>
      </div>
    </div>
  );
}
