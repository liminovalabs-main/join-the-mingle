import Link from "next/link";
import { ShieldCheck, UserCheck, Lock, Flag } from "lucide-react";

export const metadata = {
  title: "Safety & Community Standards | mingler",
  description: "How mingler protects every member with ID verification, vetted London venues, and discreet safety controls.",
};

export default function SafetyPage() {
  const pillars = [
    {
      icon: UserCheck,
      title: "Verified 18+ identity",
      body: "Every member completes Stripe Identity verification before their first booking. We verify age and date of birth without ever storing copies of your ID documents.",
    },
    {
      icon: Lock,
      title: "Tiered event privacy",
      body: "Exact start times, venue addresses, and attendee profiles are never exposed to anonymous visitors. On-the-day arrival instructions unlock only once your seat is confirmed.",
    },
    {
      icon: ShieldCheck,
      title: "Vetted London venues",
      body: "Every partner venue is reviewed by our curation team before hosting a mingle, with clear arrival points and host contacts.",
    },
    {
      icon: Flag,
      title: "Silent disconnect & reporting",
      body: "You can silently disconnect from any connection without notifying them, or file a confidential safety report directly to our moderation team.",
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-5 py-16 space-y-12">
      <header className="space-y-4">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand-coral">
          Trust &amp; Safety
        </p>
        <h1 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-brand-navy">
          Built for safe, real-world connection.
        </h1>
        <p className="text-base sm:text-lg text-muted-foreground leading-relaxed text-pretty">
          mingler is designed so meeting new people in London feels effortless, respectful, and
          transparent from your first booking to the morning after.
        </p>
      </header>

      <div className="grid gap-6 sm:grid-cols-2">
        {pillars.map((item) => {
          const Icon = item.icon;
          return (
            <section
              key={item.title}
              className="rounded-2xl border border-brand-stone/30 bg-white p-6 shadow-xs space-y-3"
            >
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-brand-navy text-brand-ivory">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="font-heading text-lg font-bold text-brand-navy">{item.title}</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{item.body}</p>
            </section>
          );
        })}
      </div>

      <section className="rounded-2xl bg-brand-navy p-8 text-brand-ivory flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-heading text-xl font-bold">Need help or want to report a concern?</h2>
          <p className="mt-1 text-sm text-brand-ivory/75">
            Reach our team anytime via the FAQ support form or from any connection card in My Mingler.
          </p>
        </div>
        <Link
          href="/faq"
          className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand-coral px-6 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-brand-coral/90 transition-colors"
        >
          Visit FAQ &amp; Support
        </Link>
      </section>
    </div>
  );
}
