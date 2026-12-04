"use client";

import * as React from "react";
import { toast } from "sonner";
import { submitPartnerEnquiry } from "@/lib/api/core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function PartnerPage() {
  const [venueName, setVenueName] = React.useState("");
  const [contactName, setContactName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [website, setWebsite] = React.useState(""); // honeypot
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await submitPartnerEnquiry({
        venue_name: venueName,
        contact_name: contactName,
        email,
        message,
        website,
      });
      setSubmitted(true);
      toast.success("Partnership enquiry sent! Our curation team will review shortly.");
    } catch {
      toast.error("Unable to submit enquiry right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-5 py-16 space-y-10">
      <header className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-brand-coral">
          Venue Partnerships
        </p>
        <h1 className="font-heading text-3xl sm:text-5xl font-black tracking-tight text-brand-navy">
          Host a mingler experience at your London venue.
        </h1>
        <p className="text-base text-muted-foreground leading-relaxed">
          Fill quieter evenings with verified, pre-booked London guests who come for great
          hospitality and memorable shared experiences.
        </p>
      </header>

      <section className="rounded-2xl border border-brand-stone/30 bg-white p-6 sm:p-8 space-y-5">
        {submitted ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-5 text-sm text-emerald-800 font-medium">
            Thank you for reaching out! Our London venue partnerships team will be in touch soon.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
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
            <Input
              required
              placeholder="Venue name *"
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                required
                placeholder="Contact name *"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
              <Input
                type="email"
                required
                placeholder="Work email *"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <textarea
              required
              rows={5}
              placeholder="Tell us about your venue, typical capacity, and ideal nights *"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-coral"
            />
            <Button type="submit" variant="coral" isLoading={submitting}>
              Submit partnership enquiry
            </Button>
          </form>
        )}
      </section>
    </div>
  );
}
