"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, ShieldCheck, Gift } from "lucide-react";
import { MingleCard } from "@/components/mingles/mingle-card";
import { useAuth } from "@/hooks/use-auth";
import { usePlatformConfig } from "@/hooks/use-platform-config";
import { getMingles } from "@/lib/api/mingles";
import { Mingle } from "@/types/mingle";
import Image from "next/image";
import { HeroBackdrop } from "@/components/home/hero-backdrop";
import { CategoryPills } from "@/components/home/category-pills";
import { DictionaryEntry } from "@/components/brand/dictionary-entry";
import { VenuePartnerCta } from "@/components/home/venue-partner-cta";

export default function Home() {
  const { user } = useAuth();
  const { config: platformConfig } = usePlatformConfig();
  const isVisitor = !user;
  const [mingles, setMingles] = useState<Mingle[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  useEffect(() => {
    let isMounted = true;
    getMingles({ page_size: 12, upcoming_only: true })
      .then((res) => {
        if (isMounted) setMingles(res.results || []);
      })
      .catch(() => {
        if (isMounted) setMingles([]);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const filteredMingles = useMemo(() => {
    if (selectedCategory === "all") return mingles.slice(0, 6);
    return mingles
      .filter((m) => m.experience_type === selectedCategory)
      .slice(0, 6);
  }, [mingles, selectedCategory]);

  return (
    <div className="w-full text-left" suppressHydrationWarning>
      {/* Hero Section — Responsive Silent Film Background & Brighter Scrim */}
      <section className="relative overflow-hidden bg-brand-navy text-brand-ivory">
        <HeroBackdrop />

        <div className="relative z-10 mx-auto max-w-6xl px-5 pb-12 pt-10 md:pb-16 md:pt-14">
          <h1 className="font-heading text-4xl font-extrabold uppercase leading-[0.88] tracking-[-0.03em] text-balance drop-shadow-sm sm:text-6xl md:text-7xl lg:text-8xl">
            The Physical<br />Social Network<span className="text-brand-coral">.</span>
          </h1>

          <p className="mt-6 max-w-2xl font-heading text-2xl font-semibold leading-tight drop-shadow-sm md:text-4xl">
            Great things to do.<br />
            <span className="text-brand-ivory/80">New people to do them with.</span>
          </p>

          <p className="mt-4 max-w-lg text-base leading-relaxed text-brand-ivory/90 drop-shadow-xs md:text-lg">
            Join small-group dinners, tastings, and workshops across London. See who is going before you book, and come solo or with friends.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href="/browse"
              className="group inline-flex items-center justify-center gap-2 rounded-full bg-brand-coral px-8 py-4 font-semibold text-white transition-all hover:bg-brand-coral/90 shadow-lg shadow-brand-coral/30 active:scale-95 cursor-pointer"
            >
              <span>Browse mingles</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link
              href="/how-it-works"
              className="inline-flex items-center justify-center rounded-full border border-brand-ivory/40 bg-brand-navy/45 backdrop-blur-xs px-8 py-4 font-semibold text-brand-ivory transition-colors hover:bg-brand-ivory/20 cursor-pointer"
            >
              How it works
            </Link>
          </div>
        </div>
      </section>

      {/* Find Your Next Mingle Section — Immediately Below Hero so Categories & Mingles Appear High Up */}
      <section className="mx-auto max-w-6xl px-5 py-10 md:py-14">
        <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-heading text-3xl font-extrabold tracking-tight text-brand-navy md:text-5xl">
              Find your next mingle<span className="text-brand-coral">.</span>
            </h2>
            <p className="mt-2 text-muted-foreground md:text-lg">
              Real experiences, real people, right now in London.
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <Link
              href="/browse?view=calendar"
              className="inline-flex items-center gap-1.5 rounded-full border border-brand-navy/15 bg-white px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-brand-navy transition-colors hover:border-brand-coral hover:text-brand-coral cursor-pointer"
            >
              <Calendar className="h-3.5 w-3.5 text-brand-coral" />
              <span>Calendar view</span>
            </Link>
            <Link
              href="/browse"
              className="hidden items-center gap-1.5 text-sm font-semibold uppercase tracking-[0.14em] text-brand-navy transition-colors hover:text-brand-coral sm:inline-flex cursor-pointer"
            >
              <span>View all Mingles</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Category Pills Bar */}
        <div className="mb-8">
          <CategoryPills
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            dynamicCategories={platformConfig.categories}
          />
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-4">
                <div className="aspect-[4/3] animate-pulse rounded-2xl bg-brand-stone/20" />
                <div className="h-5 w-3/4 animate-pulse rounded-full bg-brand-stone/20" />
                <div className="h-4 w-1/2 animate-pulse rounded-full bg-brand-stone/20" />
              </div>
            ))}
          </div>
        ) : filteredMingles.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border bg-brand-ivory/30 p-12 text-center">
            <p className="font-bold text-brand-navy text-lg">
              {selectedCategory === "all"
                ? "New London Mingles are being scheduled"
                : "No Mingles found in this category"}
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {selectedCategory === "all"
                ? "Check back shortly for upcoming dinners, tastings, and workshops."
                : "Try another category or view all upcoming London Mingles."}
            </p>
            {selectedCategory !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className="mt-4 inline-block rounded-full bg-brand-coral px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-brand-coral/90 cursor-pointer"
              >
                Show All Mingles
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {filteredMingles.map((m) => (
              <MingleCard key={m.id} mingle={m} isVisitor={isVisitor} />
            ))}
          </div>
        )}

        <div className="mt-10 text-center sm:hidden">
          <Link
            href="/browse"
            className="inline-flex items-center gap-1.5 text-sm font-semibold uppercase tracking-[0.14em] text-brand-navy cursor-pointer"
          >
            <span>View all Mingles</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* Safety Reassurance & Bring-Friends Referral Band (Positioned Below Mingles per Dec 14 Feedback) */}
      <section className="border-t border-b border-border/60 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-8 md:py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 rounded-3xl border border-brand-navy/10 bg-[#FBF8F3] p-6 sm:p-7 flex flex-col justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-2xl bg-brand-navy text-brand-ivory flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-brand-coral" />
                </div>
                <div>
                  <h2 className="font-heading text-lg sm:text-xl font-extrabold text-brand-navy">
                    Great experiences. Genuine people. Greater peace of mind.
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-brand-navy/75">
                    {platformConfig.require_identity_verification
                      ? "Meeting new people should feel exciting. That’s why every mingler completes a secure, one-time identity verification, powered by Stripe, before attending their first mingle."
                      : "Meeting new people should feel exciting and comfortable. Every venue is vetted by our founders, and most of our mingles are hosted by a member of the mingler team."}
                  </p>
                </div>
              </div>
              <div className="pl-15">
                <Link
                  href="/safety"
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-brand-navy hover:text-brand-coral transition-colors"
                >
                  <span>Our Community &amp; Safety</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-3xl border border-brand-coral/25 bg-gradient-to-br from-brand-coral/10 via-white to-brand-ivory/60 p-6 sm:p-7 flex flex-col justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-brand-coral text-white flex items-center justify-center shrink-0 shadow-sm shadow-brand-coral/25">
                  <Gift className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-heading text-lg sm:text-xl font-extrabold text-brand-navy">
                    Bring friends. Mingle for less.
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-brand-navy/75">
                    Bring one friend and earn <strong>10% off</strong>, or bring two or more and earn{" "}
                    <strong>15% off</strong> a future mingle. Available on selected experiences.
                  </p>
                </div>
              </div>
              <div className="pl-14">
                <Link
                  href="/browse"
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.14em] text-brand-coral hover:underline"
                >
                  <span>Explore eligible mingles</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Base44 Signature Editorial Moment: Dictionary Entry */}
      <section className="border-y border-border/50 bg-[#FBF8F3] py-14 md:py-20">
        <div className="mx-auto max-w-6xl px-5">
          <DictionaryEntry />
        </div>
      </section>

      {/* How Mingler Works — 4-Step Interactive Showcase matching Base44 */}
      <section className="bg-white py-16 md:py-24">
        <div className="mx-auto max-w-6xl px-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-brand-coral">
                How It Works
              </span>
              <h2 className="mt-2 font-heading text-3xl font-extrabold text-brand-navy md:text-4xl">
                Four steps to your next great mingle<span className="text-brand-coral">.</span>
              </h2>
              <p className="mt-2 text-sm text-muted-foreground md:text-base max-w-xl">
                Pick a Mingle, turn up, and only connect afterward when you both say yes.
              </p>
            </div>
            <Link
              href="/how-it-works"
              className="inline-flex items-center gap-1.5 text-sm font-semibold uppercase tracking-[0.14em] text-brand-navy hover:text-brand-coral transition-colors cursor-pointer"
            >
              <span>Learn More</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Step 1 */}
            <div className="group rounded-3xl bg-white p-6 border border-border/70 hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <div className="aspect-square w-full rounded-2xl bg-brand-stone/10 mb-5 border border-border/40 relative overflow-hidden">
                  <Image
                    src="/images/steps/step-1-join.jpg"
                    alt="Step 1: Join in seconds - verified profile"
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-brand-coral">
                  01. Join
                </span>
                <h3 className="font-heading text-lg font-bold text-brand-navy mt-1 mb-2">
                  Join in seconds
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Quick verified sign-up. Your email, phone number, and date of birth stay private.
                </p>
              </div>
            </div>

            {/* Step 2 */}
            <div className="group rounded-3xl bg-white p-6 border border-border/70 hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <div className="aspect-square w-full rounded-2xl bg-brand-stone/10 mb-5 border border-border/40 relative overflow-hidden">
                  <Image
                    src="/images/steps/step-2-find.jpg"
                    alt="Step 2: Find your mingle - handpicked experiences"
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#1F2E29]">
                  02. Find
                </span>
                <h3 className="font-heading text-lg font-bold text-brand-navy mt-1 mb-2">
                  Find your mingle
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Dine, play, create, learn. Handpicked experiences at top London venues.
                </p>
              </div>
            </div>

            {/* Step 3 */}
            <div className="group rounded-3xl bg-white p-6 border border-border/70 hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <div className="aspect-square w-full rounded-2xl bg-brand-stone/10 mb-5 border border-border/40 relative overflow-hidden">
                  <Image
                    src="/images/steps/step-3-mingle.jpg"
                    alt="Step 3: Show up & mingle - intimate social tables"
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-brand-blue">
                  03. Mingle
                </span>
                <h3 className="font-heading text-lg font-bold text-brand-navy mt-1 mb-2">
                  Show up & mingle
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Small groups of 6 to 10, with most mingles hosted by a member of the mingler team.
                </p>
              </div>
            </div>

            {/* Step 4 */}
            <div className="group rounded-3xl bg-white p-6 border border-border/70 hover:shadow-md transition-all flex flex-col justify-between">
              <div>
                <div className="aspect-square w-full rounded-2xl bg-brand-stone/10 mb-5 border border-border/40 relative overflow-hidden">
                  <Image
                    src="/images/steps/step-4-connect.jpg"
                    alt="Step 4: Mingle again - double-blind mutual connections"
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                  />
                </div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  04. Connect
                </span>
                <h3 className="font-heading text-lg font-bold text-brand-navy mt-1 mb-2">
                  Mingle again
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Once it&rsquo;s mutual, you can mingle again, invite each other to new mingles, and see which mingles you&rsquo;re attending.
                </p>
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* Venue Partner CTA Banner */}
      <VenuePartnerCta />
    </div>
  );
}
