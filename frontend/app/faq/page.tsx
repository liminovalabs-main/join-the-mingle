"use client";

import * as React from "react";
import { toast } from "sonner";
import { submitFeedbackSupport } from "@/lib/api/core";
import { usePlatformConfig } from "@/hooks/use-platform-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function buildFaqs(requireIdentity: boolean) {
  return [
    {
      q: "How do you keep mingles safe and comfortable?",
      a: requireIdentity
        ? "Safety is our priority. Every partner venue is personally vetted by our founders, most mingles are hosted by a member of the mingler team, and members complete a quick one-time Stripe Identity check before their first booking without us storing copies of their ID."
        : "Safety is our priority. Every partner venue is personally vetted by our founders, most of our mingles are hosted by a member of the mingler team, and your private details (email, phone number, and exact date of birth) are never shown to other attendees.",
    },
    {
      q: "Are mingles hosted?",
      a: "Yes. Most of our mingles are hosted by a member of the mingler team who welcomes everyone at the venue, introduces the group, and makes sure the evening runs smoothly.",
    },
    {
      q: "Why do I verify my mobile number once?",
      a: "We send a one-time SMS verification code on your first booking so we can deliver urgent on-the-day arrival updates and 3-hour reminders.",
    },
    {
      q: "How do referral rewards work?",
      a: "Invite new friends to join mingler. Once 1 new friend attends their first completed mingle, you earn 10% off your next single seat (15% for 2+ friends on the same mingle), automatically applied at checkout within 90 days.",
    },
    {
      q: "What is the cancellation policy?",
      a: "Cancellations made more than 48 hours before a mingle starts receive a full refund. Pre-capture group holds can be voided before capture.",
    },
  ];
}

export default function FAQPage() {
  const { config: platformConfig } = usePlatformConfig();
  const faqs = React.useMemo(
    () => buildFaqs(platformConfig.require_identity_verification),
    [platformConfig.require_identity_verification]
  );
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [website, setWebsite] = React.useState(""); // honeypot
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await submitFeedbackSupport({ name, email, subject, message, website });
      setSubmitted(true);
      toast.success("Thanks! Your message has been sent to the mingler team.");
    } catch {
      toast.error("Could not send your message right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-5 py-16 space-y-14">
      <header className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand-coral">
          Help &amp; FAQ
        </p>
        <h1 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-brand-navy">
          Frequently asked questions
        </h1>
      </header>

      <div className="space-y-4">
        {faqs.map((item) => (
          <details
            key={item.q}
            className="group rounded-2xl border border-brand-stone/30 bg-white p-5 open:shadow-sm"
          >
            <summary className="cursor-pointer list-none font-heading text-base font-bold text-brand-navy flex items-center justify-between gap-4">
              <span>{item.q}</span>
              <span className="text-brand-coral transition-transform group-open:rotate-45">+</span>
            </summary>
            <p className="mt-3 text-sm text-muted-foreground leading-relaxed">{item.a}</p>
          </details>
        ))}
      </div>

      <section className="rounded-2xl border border-brand-stone/30 bg-white p-6 sm:p-8 space-y-5">
        <div>
          <h2 className="font-heading text-xl font-bold text-brand-navy">Still have a question?</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Send a note to our London team and we will reply by email.
          </p>
        </div>

        {submitted ? (
          <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800 font-medium">
            Message received. We&apos;ll be in touch shortly.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Honeypot */}
            <input
              type="text"
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              className="hidden"
              aria-hidden="true"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Input
                type="email"
                required
                placeholder="Your email *"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <Input
              placeholder="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
            <textarea
              required
              rows={4}
              placeholder="How can we help? *"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-coral"
            />
            <Button type="submit" variant="coral" isLoading={submitting}>
              Send message
            </Button>
          </form>
        )}
      </section>
    </div>
  );
}
