"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Building2, Download, HeartHandshake, Repeat, Star, Users } from "lucide-react";
import { AnalyticsCohortsData, AnalyticsVenueRankingRow } from "@/types/admin";
import { Button } from "@/components/ui/button";

interface CohortsVenuesTabProps {
  cohorts: AnalyticsCohortsData | null;
  venueRankings: AnalyticsVenueRankingRow[];
}

export function CohortsVenuesTab({ cohorts, venueRankings }: CohortsVenuesTabProps) {
  const canRenderCharts = typeof window !== "undefined" && "ResizeObserver" in window;

  const handleExportVenuePayoutsCsv = () => {
    if (typeof window === "undefined") return;
    const headers = [
      "Venue Name",
      "Area",
      "Status",
      "Commission Rate (%)",
      "Completed Mingles",
      "Upcoming Mingles",
      "Presumed Attendees",
      "Gross Ticket Value (GBP)",
      "Platform Commission (GBP)",
      "Venue Payout Owed (GBP)",
      "Avg Venue Rating",
    ];
    const lines = venueRankings.map((v) =>
      [
        `"${v.venue_name.replace(/"/g, '""')}"`,
        `"${(v.area || "").replace(/"/g, '""')}"`,
        v.status,
        v.commission_rate.toFixed(1),
        v.completed_mingles,
        v.upcoming_mingles,
        v.presumed_attendees,
        v.gross_ticket_value,
        v.venue_commission,
        v.venue_payout_owed,
        v.avg_venue_rating !== null ? v.avg_venue_rating.toFixed(2) : "",
      ].join(",")
    );
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mingler-venue-payouts-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  if (!cohorts) {
    return (
      <div className="rounded-3xl border border-border/70 bg-white p-10 text-center text-sm text-muted-foreground">
        No cohort or venue settlement analytics match the current filters.
      </div>
    );
  }

  const totalPayoutOwed = venueRankings.reduce(
    (acc, v) => acc + parseFloat(v.venue_payout_owed || "0"),
    0
  );

  return (
    <div className="space-y-6 text-left">
      {/* Retention & Community Quality KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-2xl border border-brand-navy/10 bg-white p-5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Repeat Attendance Rate
            </span>
            <Repeat className="w-4 h-4 text-brand-coral" />
          </div>
          <p className="font-heading text-2xl font-extrabold text-brand-navy">
            {cohorts.repeat_attendance_rate_pct.toFixed(1)}%
          </p>
          <p className="text-[11px] text-muted-foreground">
            {cohorts.returning_attendees} returning / {cohorts.unique_presumed_attendees} unique
            presumed attendees
          </p>
        </div>

        <div className="rounded-2xl border border-brand-navy/10 bg-white p-5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              First-Time vs Returning
            </span>
            <Users className="w-4 h-4 text-brand-blue" />
          </div>
          <p className="font-heading text-2xl font-extrabold text-brand-navy">
            {cohorts.first_time_attendees}{" "}
            <span className="text-sm font-semibold text-muted-foreground">new</span>{" "}
            <span className="text-brand-coral">/</span> {cohorts.returning_attendees}{" "}
            <span className="text-sm font-semibold text-muted-foreground">repeat</span>
          </p>
          <p className="text-[11px] text-muted-foreground">
            Excludes audited Known No-Shows (Addendum §1)
          </p>
        </div>

        <div className="rounded-2xl border border-brand-navy/10 bg-white p-5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Mutual Connections
            </span>
            <HeartHandshake className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-heading text-2xl font-extrabold text-brand-navy">
            {cohorts.mutual_connections_count}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Accepted friend connections across platform
          </p>
        </div>

        <div className="rounded-2xl border border-brand-navy/10 bg-white p-5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Experience &amp; Venue Rating
            </span>
            <Star className="w-4 h-4 text-amber-500" />
          </div>
          <p className="font-heading text-2xl font-extrabold text-brand-navy">
            {cohorts.avg_experience_rating !== null
              ? `${cohorts.avg_experience_rating.toFixed(2)}★`
              : "—"}
            <span className="text-xs font-semibold text-muted-foreground ml-2">
              Venue:{" "}
              {cohorts.avg_venue_rating !== null ? `${cohorts.avg_venue_rating.toFixed(2)}★` : "—"}
            </span>
          </p>
          <p className="text-[11px] text-muted-foreground">
            Based on {cohorts.feedback_count} post-mingle reviews
          </p>
        </div>
      </div>

      {/* Attendance Frequency Distribution Chart */}
      <div className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
        <div>
          <h3 className="font-heading text-base font-extrabold text-brand-navy">
            Member Presumed-Attendance Cohort Buckets
          </h3>
          <p className="text-xs text-muted-foreground">
            Distribution of unique members by completed mingles attended (excluding audited Known
            No-Shows)
          </p>
        </div>

        <div className="h-64 w-full">
          {canRenderCharts ? (
            <ResponsiveContainer width="100%" height={248} minWidth={240} minHeight={200}>
              <BarChart
                data={cohorts.attendance_buckets}
                margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" vertical={false} />
                <XAxis
                  dataKey="bucket"
                  tick={{ fontSize: 12, fill: "#101B2D", fontWeight: 700 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "#5A6577" }}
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
                <Bar
                  dataKey="members"
                  name="Unique Members"
                  fill="#FF5C62"
                  radius={[8, 8, 0, 0]}
                  barSize={42}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : null}
        </div>
      </div>

      {/* Partner Venue Rankings & Payout Settlement Table */}
      <div className="rounded-3xl border border-brand-navy/10 bg-white shadow-2xs overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-brand-navy/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-coral">
              <Building2 className="w-3.5 h-3.5" />
              Partner Settlement Ledger
            </div>
            <h3 className="font-heading text-base font-extrabold text-brand-navy mt-0.5">
              Partner Venue Rankings &amp; Payouts Owed
            </h3>
            <p className="text-xs text-muted-foreground">
              Total partner payouts owed for filtered period:{" "}
              <strong className="text-brand-navy tabular-nums">£{totalPayoutOwed.toFixed(2)}</strong>
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportVenuePayoutsCsv}
            disabled={venueRankings.length === 0}
            className="h-9 rounded-xl border-brand-navy/20 text-xs font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Export Venue Payouts CSV
          </Button>
        </div>

        <div
          role="region"
          aria-label="Partner venue rankings and payouts owed"
          tabIndex={0}
          className="overflow-x-auto"
        >
          <table className="w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 z-10 border-b border-brand-stone/30 bg-[#FBF8F3] text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3.5 font-bold text-brand-navy">Venue &amp; Area</th>
                <th className="px-3 py-3.5 text-right">Take Rate</th>
                <th className="px-3 py-3.5 text-right">Completed</th>
                <th className="px-3 py-3.5 text-right">Upcoming</th>
                <th className="px-3 py-3.5 text-right">Presumed Attendees</th>
                <th className="px-3 py-3.5 text-right">Gross Tickets</th>
                <th className="px-3 py-3.5 text-right">Commission</th>
                <th className="px-3 py-3.5 text-right">Venue Payout Owed</th>
                <th className="px-4 py-3.5 text-right">Rating</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-stone/20 tabular-nums">
              {venueRankings.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                    No venue settlement activity recorded in this period.
                  </td>
                </tr>
              ) : (
                venueRankings.map((v) => (
                  <tr key={v.venue_id} className="hover:bg-[#FBF8F3]/60 transition-colors">
                    <th scope="row" className="px-4 py-3.5 font-semibold text-brand-navy">
                      <div>{v.venue_name}</div>
                      <div className="text-[11px] font-normal text-muted-foreground">{v.area}</div>
                    </th>
                    <td className="px-3 py-3.5 text-right">{v.commission_rate.toFixed(1)}%</td>
                    <td className="px-3 py-3.5 text-right">{v.completed_mingles}</td>
                    <td className="px-3 py-3.5 text-right">{v.upcoming_mingles}</td>
                    <td className="px-3 py-3.5 text-right font-semibold text-brand-navy">
                      {v.presumed_attendees}
                    </td>
                    <td className="px-3 py-3.5 text-right">£{v.gross_ticket_value}</td>
                    <td className="px-3 py-3.5 text-right text-emerald-700 font-semibold">
                      £{v.venue_commission}
                    </td>
                    <td className="px-3 py-3.5 text-right font-bold text-brand-navy">
                      £{v.venue_payout_owed}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {v.avg_venue_rating !== null ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                          {v.avg_venue_rating.toFixed(1)}
                          <span className="text-[10px] text-muted-foreground font-normal">
                            ({v.rating_count})
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
