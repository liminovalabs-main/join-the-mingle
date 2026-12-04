export const metadata = {
  title: "Privacy Policy — mingler",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16 space-y-6">
      <p className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-900">
        Draft placeholder — pending legal review (placeholder-v0)
      </p>
      <h1 className="font-heading text-3xl sm:text-4xl font-black text-brand-navy">
        Privacy Policy (UK GDPR)
      </h1>
      <div className="space-y-4 text-sm leading-relaxed text-muted-foreground">
        <p>
          mingler processes personal data in accordance with UK GDPR and the Data Protection Act
          2018. This placeholder policy will be finalised following legal review prior to public launch.
        </p>
        <h2 className="font-heading text-lg font-bold text-brand-navy pt-2">1. Private Data Safeguards</h2>
        <p>
          Your legal name, email address, mobile number, and date of birth are never exposed to
          anonymous visitors or public attendee rosters. Stripe Identity verifies your document
          directly; mingler never stores ID document images.
        </p>
        <h2 className="font-heading text-lg font-bold text-brand-navy pt-2">2. Your Rights</h2>
        <p>
          You may update your consent preferences in My Mingler or request account erasure at any
          time.
        </p>
      </div>
    </div>
  );
}
