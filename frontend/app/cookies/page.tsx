export const metadata = {
  title: "Cookie Policy — mingler",
};

export default function CookiesPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16 space-y-6">
      <p className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-amber-900">
        Draft placeholder — pending legal review (placeholder-v0)
      </p>
      <h1 className="font-heading text-3xl sm:text-4xl font-black text-brand-navy">
        Cookie Policy
      </h1>
      <div className="space-y-4 text-sm leading-relaxed text-muted-foreground">
        <p>
          We use strictly necessary cookies and local storage tokens for authentication, session
          security, and remembering your cookie preference.
        </p>
        <p>
          Optional analytics cookies are disabled by default and only activated if you click
          &ldquo;Accept all&rdquo; on our UK cookie banner.
        </p>
      </div>
    </div>
  );
}
