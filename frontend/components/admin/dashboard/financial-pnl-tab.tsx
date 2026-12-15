"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AnalyticsFinancials, AnalyticsWaterfallStep } from "@/types/admin";

function gbp(val: number): string {
  return `£${val.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const KIND_COLORS: Record<AnalyticsWaterfallStep["kind"], string> = {
  gross: "#5478A8",
  deduction: "#FF5C62",
  revenue: "#10B981",
  subtotal: "#101B2D",
  net: "#059669",
};

export function FinancialPnlTab({ financials }: { financials: AnalyticsFinancials | null }) {
  const canRenderCharts = typeof window !== "undefined" && "ResizeObserver" in window;

  if (!financials) {
    return (
      <div className="rounded-3xl border border-border/70 bg-white p-10 text-center text-sm text-muted-foreground">
        No financial P&amp;L data available.
      </div>
    );
  }

  const n = (v: string) => parseFloat(v || "0");

  const stripeProcessing = n(financials.stripe_processing_fees ?? financials.stripe_fees);
  const stripeIdentity = n(financials.stripe_identity_fees ?? "0");
  const idChecksCount = financials.stripe_identity_checks_count ?? 0;

  const steps: AnalyticsWaterfallStep[] =
    financials.waterfall_steps && financials.waterfall_steps.length > 0
      ? financials.waterfall_steps
      : [
          { step: "Gross Tickets", amount: n(financials.gross_ticket_value), kind: "gross" },
          { step: "Venue Payout", amount: -n(financials.venue_payout_owed), kind: "deduction" },
          { step: "Venue Commission", amount: n(financials.venue_commission), kind: "revenue" },
          { step: "Booking Fees", amount: n(financials.fee_revenue), kind: "revenue" },
          { step: "Referral Discounts", amount: -n(financials.referral_discount_cost), kind: "deduction" },
          { step: "Platform Gross", amount: n(financials.platform_gross_revenue), kind: "subtotal" },
          { step: "Stripe Checkout Fees", amount: -stripeProcessing, kind: "deduction" },
          { step: "Stripe Identity Fees", amount: -stripeIdentity, kind: "deduction" },
          { step: "Output VAT", amount: -n(financials.output_vat), kind: "deduction" },
          { step: "Net Contribution", amount: n(financials.net_contribution), kind: "net" },
        ];

  // Platform-revenue bridge (excludes pass-through gross/venue payout so the scale stays readable)
  const bridgeSteps = steps.filter((s) => s.step !== "Gross Tickets" && s.step !== "Venue Payout");
  let running = 0;
  const waterfallData = bridgeSteps.map((s) => {
    if (s.kind === "subtotal" || s.kind === "net") {
      running = s.amount;
      return { name: s.step, base: 0, value: Math.abs(s.amount), raw: s.amount, kind: s.kind };
    }
    const start = running;
    running += s.amount;
    return {
      name: s.step,
      base: Math.min(start, running),
      value: Math.abs(s.amount),
      raw: s.amount,
      kind: s.kind,
    };
  });

  const rows = [
    { label: "Gross Ticket Value", value: gbp(n(financials.gross_ticket_value)) },
    { label: "Venue Commission", value: gbp(n(financials.venue_commission)) },
    { label: "Venue Payout Owed", value: gbp(n(financials.venue_payout_owed)) },
    { label: "Booking Fee Revenue", value: gbp(n(financials.fee_revenue)) },
    { label: "Referral Discount Cost (mingler-funded)", value: `-${gbp(n(financials.referral_discount_cost))}` },
    { label: "Platform Gross Revenue", value: gbp(n(financials.platform_gross_revenue)), sub: true },
    { label: "Stripe Payment Processing Fees", value: `-${gbp(stripeProcessing)}` },
    {
      label:
        idChecksCount > 0
          ? `Stripe Identity Verification Fees (${idChecksCount} checks)`
          : "Stripe Identity Verification Fees (one-time KYC)",
      value: `-${gbp(stripeIdentity)}`,
    },
    { label: "UK Agent Output VAT", value: `-${gbp(n(financials.output_vat))}` },
    { label: "Net Contribution", value: gbp(n(financials.net_contribution)), highlight: true },
  ];

  const margin =
    n(financials.gross_ticket_value) > 0
      ? ((n(financials.net_contribution) / n(financials.gross_ticket_value)) * 100).toFixed(1)
      : "0.0";

  return (
    <div className="space-y-6 text-left">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
        <div className="rounded-2xl border border-brand-navy/10 bg-white p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Gross ticket value</p>
          <p className="mt-2 font-heading text-2xl font-extrabold text-brand-navy">{gbp(n(financials.gross_ticket_value))}</p>
          <p className="text-xs text-muted-foreground mt-1">Venue payout owed: {gbp(n(financials.venue_payout_owed))}</p>
        </div>
        <div className="rounded-2xl border border-brand-navy/10 bg-white p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Platform gross revenue</p>
          <p className="mt-2 font-heading text-2xl font-extrabold text-brand-navy">{gbp(n(financials.platform_gross_revenue))}</p>
          <p className="text-xs text-muted-foreground mt-1">Commission + fees − referral cost</p>
        </div>
        <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-50/70 to-white p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Net contribution</p>
          <p className="mt-2 font-heading text-2xl font-extrabold text-emerald-700">{gbp(n(financials.net_contribution))}</p>
          <p className="text-xs text-muted-foreground mt-1">{margin}% of gross ticket value</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
          <div>
            <h3 className="font-heading text-base font-extrabold text-brand-navy">Platform Revenue Bridge</h3>
            <p className="text-xs text-muted-foreground">
              From commission &amp; fees to net contribution after referrals, Stripe and VAT
            </p>
          </div>
          <div className="h-80 w-full">
            {canRenderCharts ? (
              <ResponsiveContainer width="100%" height={310} minWidth={260} minHeight={240}>
                <BarChart data={waterfallData} margin={{ top: 10, right: 12, left: 0, bottom: 30 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" vertical={false} />
                  <XAxis
                    dataKey="name"
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                    tick={{ fontSize: 10, fill: "#101B2D", fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tickFormatter={(v) => `£${v}`} tick={{ fontSize: 11, fill: "#5A6577" }} axisLine={false} tickLine={false} width={54} />
                  <Tooltip
                    formatter={(_v: unknown, name: unknown, item: { payload?: { raw?: number } }) =>
                      String(name) === "base" ? [null, null] : [gbp(item?.payload?.raw ?? 0), "Amount"]
                    }
                    contentStyle={{ borderRadius: "12px", border: "1px solid #E5DFD3", fontSize: "12px" }}
                  />
                  <Bar dataKey="base" stackId="w" fill="transparent" />
                  <Bar dataKey="value" stackId="w" radius={[6, 6, 0, 0]} barSize={34}>
                    {waterfallData.map((d) => (
                      <Cell key={d.name} fill={KIND_COLORS[d.kind as AnalyticsWaterfallStep["kind"]]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : null}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-3xl border border-brand-navy/10 bg-white shadow-2xs overflow-hidden">
          <div className="px-5 py-4 border-b border-brand-stone/30 bg-[#FBF8F3]">
            <h3 className="font-heading text-sm font-extrabold uppercase tracking-wider text-brand-navy">P&amp;L Ledger</h3>
          </div>
          <div className="divide-y divide-brand-stone/20 tabular-nums">
            {rows.map((r) => (
              <div
                key={r.label}
                className={`flex items-center justify-between px-5 py-3.5 text-sm ${
                  r.highlight
                    ? "bg-brand-navy text-brand-ivory font-bold"
                    : r.sub
                    ? "bg-[#FBF8F3] font-semibold text-brand-navy"
                    : "text-brand-navy"
                }`}
              >
                <span>{r.label}</span>
                <span className="font-mono">{r.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
