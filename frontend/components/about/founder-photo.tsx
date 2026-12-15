import * as React from "react";
import Image from "next/image";

/**
 * Editorial founder portrait card for Meriam and KJ (matching the original Base44 About page).
 */
export function FounderPhoto() {
  return (
    <div className="w-full max-w-sm rounded-[2rem] bg-white p-3.5 shadow-[0_24px_60px_-30px_rgba(16,27,45,0.35)] border border-border/60">
      <div className="relative aspect-[5/4] w-full overflow-hidden rounded-[1.5rem] bg-brand-navy/5">
        <Image
          src="/images/founders/meriam-kj.jpg"
          alt="Meriam and Karim, founders of mingler"
          fill
          className="object-cover object-top"
          sizes="(max-width: 768px) 100vw, 380px"
        />
      </div>
      <div className="px-3 pt-4 pb-2 flex items-center justify-between gap-3">
        <div>
          <p className="font-heading text-xl font-black tracking-tight text-brand-navy leading-tight">
            Meriam &amp; Karim
          </p>
          <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-navy/60">
            Founders of mingler, London
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-brand-coral/12 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-brand-coral">
          Since Day One
        </span>
      </div>
    </div>
  );
}
