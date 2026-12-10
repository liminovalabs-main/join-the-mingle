"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Award,
  CalendarCheck2,
  PoundSterling,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import { AnalyticsOverview } from "@/types/admin";

function formatGBP(val: string | number): string {
  const num = typeof val === "number" ? val : parseFloat(val || "0");
  return `£${num.toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function OverviewTab({ overview }: { overview: AnalyticsOverview | null }) {
  const canRenderCharts = typeof window !== "undefined" && "ResizeObserver" in window;

  if (!overview) {
    return (
      <div className="rounded-3xl border border-border/70 bg-white p-10 text-center text-sm text-muted-foreground">
        No overview metrics available yet.
      </div>
    );
  }

  const verifiedRatio =
    overview.active_members > 0
      ? Math.round((overview.verified_members / overview.active_members) * 100)
      : 0;

  const trendData =
    overview.trend_series && overview.trend_series.length > 0
      ? overview.trend_series
      : [
          {
            date: "current",
            label: "Current",
            gross_ticket_value: parseFloat(overview.financials.gross_ticket_value || "0"),
            platform_gross_revenue: parseFloat(overview.financials.platform_gross_revenue || "0"),
            net_contribution: parseFloat(overview.financials.net_contribution || "0"),
            bookings_count: overview.presumed_attendees,
          },
        ];

  const seatMix = overview.seat_mix || {
    confirmed_places: overview.presumed_attendees,
    active_holds: 0,
    waitlist_count: 0,
  };

  const seatMixData = [
    { name: "Confirmed Places", count: seatMix.confirmed_places, color: "#101B2D" },
    { name: "24h Invite Holds", count: seatMix.active_holds, color: "#F59E0B" },
    { name: "Waitlist Demand", count: seatMix.waitlist_count, color: "#FF5C62" },
  ];

  const referralFunnelData = [
    { stage: "Issued", count: overview.referrals.issued_count, fill: "#5478A8" },
    { stage: "Available", count: overview.referrals.available_count, fill: "#10B981" },
    { stage: "Reserved", count: overview.referrals.reserved_count, fill: "#F59E0B" },
    { stage: "Redeemed", count: overview.referrals.redeemed_count, fill: "#FF5C62" },
  ];

  const categoryData =
    overview.category_breakdown && overview.category_breakdown.length > 0
      ? overview.category_breakdown
      : [
          {
            category: "All Mingles",
            confirmed_places: seatMix.confirmed_places,
            gross_ticket_value: parseFloat(overview.financials.gross_ticket_value || "0"),
            net_contribution: parseFloat(overview.financials.net_contribution || "0"),
          },
        ];

  const kpiCards = [
    {
      label: "Presumed attendees",
      value: overview.presumed_attendees.toLocaleString("en-GB"),
      sub: "Presumed attendance (settled completed places)",
      badge: `${overview.completed_mingles} completed`,
      icon: <Users className="w-4 h-4 text-brand-coral" />,
    },
    {
      label: "Average group size",
      value: overview.average_group_size.toFixed(1),
      sub:
        overview.confirmed_place_average !== undefined
          ? `Confirmed-place avg: ${overview.confirmed_place_average.toFixed(1)} / mingle`
          : "Attendance per completed mingle",
      badge: "Target 6–10",
      icon: <CalendarCheck2 className="w-4 h-4 text-brand-blue" />,
    },
    {
      label: "Gross ticket value",
      value: formatGBP(overview.financials.gross_ticket_value),
      sub: `Platform gross: ${formatGBP(overview.financials.platform_gross_revenue)}`,
      badge: `Fees ${formatGBP(overview.financials.fee_revenue)}`,
      icon: <PoundSterling className="w-4 h-4 text-brand-navy" />,
    },
    {
      label: "Net contribution",
      value: formatGBP(overview.financials.net_contribution),
      sub: `After Stripe (${formatGBP(overview.financials.stripe_fees)}) & VAT`,
      badge: "Take-home margin",
      icon: <TrendingUp className="w-4 h-4 text-emerald-600" />,
      accent: true,
    },
    {
      label: "Active & verified members",
      value: `${overview.verified_members} / ${overview.active_members}`,
      sub: "One-time Stripe Identity completion rate",
      badge: `${verifiedRatio}% KYC`,
      icon: <ShieldCheck className="w-4 h-4 text-emerald-600" />,
    },
    {
      label: "Referral rewards redeemed",
      value: `${overview.referrals.redeemed_count} / ${overview.referrals.issued_count}`,
      sub: `Realised cost: ${formatGBP(overview.referrals.realised_discount_cost)}`,
      badge: `${overview.referrals.available_count} active`,
      icon: <Award className="w-4 h-4 text-brand-coral" />,
    },
  ];

  return (
    <div className="space-y-6 text-left">
      {/* ROW 1: 6 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl border p-5 transition-all ${
              card.accent
                ? "border-emerald-500/30 bg-gradient-to-br from-emerald-50/60 via-white to-white shadow-xs"
                : "border-brand-navy/10 bg-white shadow-2xs"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                {card.label}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="rounded-full bg-[#FBF8F3] border border-border/60 px-2.5 py-0.5 text-[10px] font-bold text-brand-navy whitespace-nowrap">
                  {card.badge}
                </span>
                <div className="w-8 h-8 rounded-xl bg-[#FBF8F3] flex items-center justify-center shrink-0">
                  {card.icon}
                </div>
              </div>
            </div>
            <p className="mt-3 font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy tabular-nums">
              {card.value}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* ROW 2: Revenue Trajectory Area Chart (8 cols) + Seat State Mix (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="font-heading text-base font-extrabold text-brand-navy">
                Gross Ticket Volume vs. Net Platform Contribution
              </h3>
              <p className="text-xs text-muted-foreground">
                Weekly settled booking volume (£) vs. net margin retained by mingler
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-brand-navy">
                <span className="w-2.5 h-2.5 rounded-full bg-[#5478A8]" /> Gross Tickets
              </span>
              <span className="inline-flex items-center gap-1.5 text-brand-navy">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF5C62]" /> Net Contribution
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            {canRenderCharts ? (
              <ResponsiveContainer width="100%" height={280} minWidth={260} minHeight={240}>
                <AreaChart data={trendData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradGross" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#5478A8" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#5478A8" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradNet" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#FF5C62" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#FF5C62" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "#5A6577" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `£${v}`}
                    tick={{ fontSize: 11, fill: "#5A6577" }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      formatGBP(Number(value || 0)),
                      String(name) === "gross_ticket_value" ? "Gross Ticket Value" : "Net Contribution",
                    ]}
                    contentStyle={{
                      borderRadius: "14px",
                      border: "1px solid #E5DFD3",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="gross_ticket_value"
                    stroke="#5478A8"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#gradGross)"
                  />
                  <Area
                    type="monotone"
                    dataKey="net_contribution"
                    stroke="#FF5C62"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#gradNet)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center rounded-2xl bg-[#FBF8F3] text-xs text-muted-foreground">
                Trend chart ready ({trendData.length} weekly buckets)
              </div>
            )}
          </div>
        </div>

        {/* Seat & Invitation Hold State Breakdown */}
        <div className="lg:col-span-4 rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs flex flex-col justify-between">
          <div>
            <h3 className="font-heading text-base font-extrabold text-brand-navy">
              Seat &amp; Hold Allocation
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              24h invitation holds reduce availability without inflating confirmed occupancy.
            </p>
          </div>

          <div className="h-52 w-full my-3">
            {canRenderCharts ? (
              <ResponsiveContainer width="100%" height={200} minWidth={200} minHeight={180}>
                <BarChart
                  data={seatMixData}
                  layout="vertical"
                  margin={{ top: 8, right: 18, left: 6, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#5A6577" }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={118}
                    tick={{ fontSize: 11, fill: "#101B2D", fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #E5DFD3",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 8, 8, 0]} barSize={22}>
                    {seatMixData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : null}
          </div>

          <div className="space-y-2 border-t border-border/60 pt-3 text-xs tabular-nums">
            {seatMixData.map((item) => (
              <div key={item.name} className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-muted-foreground">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.name}
                </span>
                <strong className="text-brand-navy">{item.count}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ROW 3: Referral Rewards Funnel + Category Revenue Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-base font-extrabold text-brand-navy">
                Referral Rewards Lifecycle
              </h3>
              <p className="text-xs text-muted-foreground">
                10% / 15% post-mingle rewards (mingler-funded, zero double counting)
              </p>
            </div>
            <span className="rounded-full bg-brand-coral/10 px-3 py-1 text-xs font-bold text-brand-coral tabular-nums">
              Cost: {formatGBP(overview.referrals.realised_discount_cost)}
            </span>
          </div>

          <div className="h-52 w-full">
            {canRenderCharts ? (
              <ResponsiveContainer width="100%" height={200} minWidth={220} minHeight={180}>
                <BarChart data={referralFunnelData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" vertical={false} />
                  <XAxis
                    dataKey="stage"
                    tick={{ fontSize: 11, fill: "#101B2D", fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#5A6577" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #E5DFD3",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" radius={[8, 8, 0, 0]} barSize={36}>
                    {referralFunnelData.map((entry) => (
                      <Cell key={entry.stage} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : null}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-border/60 text-xs tabular-nums">
            <div>
              <span className="text-muted-foreground">Issued:</span>{" "}
              <strong className="text-brand-navy">{overview.referrals.issued_count}</strong>
            </div>
            <div>
              <span className="text-muted-foreground">Available:</span>{" "}
              <strong className="text-emerald-700">{overview.referrals.available_count}</strong>
            </div>
            <div>
              <span className="text-muted-foreground">Redeemed:</span>{" "}
              <strong className="text-brand-coral">{overview.referrals.redeemed_count}</strong>
            </div>
            <div>
              <span className="text-muted-foreground">Expiring ≤30d:</span>{" "}
              <strong className="text-amber-700">{overview.referrals.expiring_30d_count}</strong>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
          <div>
            <h3 className="font-heading text-base font-extrabold text-brand-navy">
              Revenue by Mingle Category
            </h3>
            <p className="text-xs text-muted-foreground">
              Gross ticket volume vs. net platform contribution across London formats
            </p>
          </div>

          <div className="h-56 w-full">
            {canRenderCharts ? (
              <ResponsiveContainer width="100%" height={220} minWidth={220} minHeight={180}>
                <BarChart data={categoryData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 11, fill: "#101B2D" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `£${v}`}
                    tick={{ fontSize: 11, fill: "#5A6577" }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip
                    formatter={(v: unknown) => formatGBP(Number(v || 0))}
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #E5DFD3",
                      fontSize: "12px",
                    }}
                  />
                  <Bar
                    dataKey="gross_ticket_value"
                    name="Gross Ticket Value"
                    fill="#101B2D"
                    radius={[6, 6, 0, 0]}
                    barSize={24}
                  />
                  <Bar
                    dataKey="net_contribution"
                    name="Net Contribution"
                    fill="#FF5C62"
                    radius={[6, 6, 0, 0]}
                    barSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
