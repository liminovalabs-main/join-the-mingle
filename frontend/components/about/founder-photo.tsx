import * as React from "react";
import Image from "next/image";

/**
 * Editorial founder & London experience card for Meriam and KJ.
 */
export function FounderPhoto() {
  return (
    <div className="w-full max-w-sm rounded-[2rem] bg-white p-3.5 shadow-[0_24px_60px_-30px_rgba(16,27,45,0.35)] border border-border/60">
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[1.5rem] bg-brand-navy">
        <Image
          src="/images/mingles/enrica-cooking-class.jpg"
          alt="Small-group culinary experience in London curated by mingler"
          fill
          className="object-cover opacity-70"
          sizes="(max-width: 768px) 100vw, 380px"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-navy via-brand-navy/45 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-6 text-left text-brand-ivory">
          <span className="inline-block rounded-full bg-brand-coral/90 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white mb-3">
            London Since Day One
          </span>
          <p className="font-heading text-3xl font-black tracking-tight text-brand-ivory">
            M &amp; KJ
          </p>
          <p className="mt-1 text-xs uppercase tracking-[0.18em] text-brand-ivory/80">
            Founders of mingler &mdash; London
          </p>
        </div>
      </div>
    </div>
  );
}
