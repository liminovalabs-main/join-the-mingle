"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { MinglerLogo } from "@/components/brand/mingler-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function AdminLoginPage() {
  const { login, logout, isAuthenticated, user } = useAuth();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (isAuthenticated && user?.role === "admin" && typeof window !== "undefined") {
      window.location.assign("/admin");
    }
  }, [isAuthenticated, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Please enter your administrator email and password.");
      return;
    }
    setError(null);
    setSubmitting(true);
    if (isAuthenticated && user?.role !== "admin") {
      await logout();
    }
    const ok = await login(email.trim(), password);
    setSubmitting(false);
    if (!ok) {
      setError("Invalid administrator credentials or inactive account.");
    }
  };

  return (
    <div className="min-h-dvh bg-brand-navy text-brand-ivory flex flex-col justify-between p-6 sm:p-10">
      <div className="flex items-center justify-between max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <MinglerLogo useImage heightClass="h-7" />
          <span className="rounded-full bg-brand-coral/20 border border-brand-coral/40 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-brand-coral">
            Admin Console
          </span>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-ivory/70 hover:text-brand-ivory transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to mingler.co.uk
        </Link>
      </div>

      <main className="w-full max-w-md mx-auto my-auto py-10">
        <div className="rounded-3xl border border-brand-ivory/15 bg-white text-brand-navy p-8 sm:p-10 shadow-2xl space-y-6 text-left">
          <div className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-brand-navy text-brand-ivory flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-brand-coral" />
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral pt-1">
              Founder &amp; Operator Access
            </p>
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy">
              Sign in to Admin Console
            </h1>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Dedicated analytics, event operations, financial P&amp;L, and member safety workspace.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-email"
                className="text-xs font-bold uppercase tracking-wider text-brand-navy/80"
              >
                Admin Email
              </label>
              <Input
                id="admin-email"
                type="email"
                autoComplete="username"
                placeholder="founder@mingler.co.uk"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="admin-password"
                className="text-xs font-bold uppercase tracking-wider text-brand-navy/80"
              >
                Password
              </label>
              <Input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <Button
              type="submit"
              variant="coral"
              isLoading={submitting}
              className="w-full h-11 rounded-xl text-xs font-bold uppercase tracking-wider shadow-md shadow-brand-coral/20"
            >
              <Lock className="w-3.5 h-3.5 mr-1.5" />
              Enter Admin Console
            </Button>
          </form>

          <p className="text-[11px] text-muted-foreground text-center pt-2 border-t border-border/60">
            All operator actions are logged to the immutable Mingle Ltd audit trail.
          </p>
        </div>
      </main>

      <p className="text-center text-[11px] text-brand-ivory/45">
        Mingle Ltd (trading as mingler) &bull; England &amp; Wales Co. No. 17519431
      </p>
    </div>
  );
}
