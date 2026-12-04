export const metadata = {
  title: "Terms & Conditions — mingler",
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16 space-y-6">
      <p className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-900">
        Draft placeholder — pending legal review (placeholder-v0)
      </p>
      <h1 className="font-heading text-3xl sm:text-4xl font-black text-brand-navy">
        Terms &amp; Conditions
      </h1>
      <div className="space-y-4 text-sm leading-relaxed text-muted-foreground">
        <p>
          These placeholder terms govern your use of mingler in the United Kingdom and will be
          replaced by solicitor-reviewed terms prior to full public launch.
        </p>
        <h2 className="font-heading text-lg font-bold text-brand-navy pt-2">1. Eligibility</h2>
        <p>
          All members must be at least 18 years old and complete identity verification prior to
          attending a mingle.
        </p>
        <h2 className="font-heading text-lg font-bold text-brand-navy pt-2">2. Bookings &amp; Refunds</h2>
        <p>
          Tickets may be cancelled for a full refund more than 48 hours before the scheduled start
          time. Group holds that are not verified within 24 hours are released automatically.
        </p>
      </div>
    </div>
  );
}
