"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpDown, CheckCircle2, ExternalLink, Star } from "lucide-react";
import { AnalyticsMingleRow } from "@/types/admin";

type SortKey = "event_date" | "occupancy" | "net_contribution";

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDayMonth(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

export function MinglePerformanceTab({ rows }: { rows: AnalyticsMingleRow[] }) {
  const [sortKey, setSortKey] = React.useState<SortKey>("event_date");
  const [sortAsc, setSortAsc] = React.useState(false);

  if (!rows.length) {
    return (
      <div className="rounded-3xl border border-brand-navy/10 bg-white p-10 text-center text-sm text-muted-foreground">
        No Mingles match the current filters.
      </div>
    );
  }

  const sortedRows = [...rows].sort((a, b) => {
    let cmp = 0;
    if (sortKey === "event_date") {
      cmp = a.event_date.localeCompare(b.event_date);
    } else if (sortKey === "occupancy") {
      const occA = a.capacity > 0 ? a.confirmed_places / a.capacity : 0;
      const occB = b.capacity > 0 ? b.confirmed_places / b.capacity : 0;
      cmp = occA - occB;
    } else {
      cmp =
        parseFloat(a.financials.net_contribution || "0") -
        parseFloat(b.financials.net_contribution || "0");
    }
    return sortAsc ? cmp : -cmp;
  });

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const atRiskRows = rows.filter((r) => r.is_at_risk);
  const totalConfirmed = rows.reduce((sum, r) => sum + r.confirmed_places, 0);
  const totalCapacity = rows.reduce((sum, r) => sum + r.capacity, 0);
  const overallFillPct =
    totalCapacity > 0 ? Math.round((totalConfirmed / totalCapacity) * 100) : 0;
  const totalNet = rows.reduce(
    (sum, r) => sum + parseFloat(r.financials.net_contribution || "0"),
    0
  );

  const occupancyRows = sortedRows.slice(0, 8);

  return (
    <div className="space-y-6 text-left">
      {/* 1. Compact 3-Card Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
        <div className="rounded-2xl border border-brand-navy/10 bg-white p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Confirmed Seats
          </p>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              {totalConfirmed} / {totalCapacity}
            </span>
            <span className="rounded-full bg-[#FBF8F3] border border-brand-navy/10 px-2.5 py-0.5 text-xs font-bold text-brand-navy">
              {overallFillPct}% filled
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Across {rows.length} {rows.length === 1 ? "Mingle" : "Mingles"}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-5 shadow-2xs ${
            atRiskRows.length > 0
              ? "border-brand-coral/30 bg-brand-coral/5"
              : "border-brand-navy/10 bg-white"
          }`}
        >
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Needs Attention
          </p>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span
              className={`font-heading text-2xl sm:text-3xl font-extrabold ${
                atRiskRows.length > 0 ? "text-brand-coral" : "text-brand-navy"
              }`}
            >
              {atRiskRows.length}
            </span>
            <span className="text-xs font-semibold text-muted-foreground">
              below minimum attendance
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {atRiskRows.length > 0
              ? "Review before venue commitment deadline"
              : "All upcoming Mingles meet minimum seats"}
          </p>
        </div>

        <div className="rounded-2xl border border-brand-navy/10 bg-white p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Net Contribution
          </p>
          <p className="mt-2 font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
            £{totalNet.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            After Stripe fees, venue payouts, and VAT
          </p>
        </div>
      </div>

      {/* 2. Scannable At-Risk Alert Banner with Direct Roster Links */}
      {atRiskRows.length > 0 && (
        <div className="rounded-2xl border border-brand-coral/30 bg-brand-coral/5 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-brand-coral shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-heading text-sm font-extrabold text-brand-navy">
                {atRiskRows.length} {atRiskRows.length === 1 ? "Mingle" : "Mingles"} below minimum
                attendance
              </p>
              <p className="text-xs text-brand-navy/75">
                Review before the venue commitment deadline. No automatic cancellation occurs.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {atRiskRows.map((m) => (
              <Link
                key={m.mingle_id}
                href={`/admin/mingles?inspect=${m.mingle_id}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-white border border-brand-coral/30 px-3 py-1.5 text-xs font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral transition-colors whitespace-nowrap"
              >
                <span className="max-w-[200px] truncate">{m.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 3. Clean, Spacious Occupancy Breakdown (Zero Overlapping SVG Labels) */}
      <div className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-base font-extrabold text-brand-navy">
              Seat Occupancy by Mingle
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Confirmed places, active 24h holds, and remaining open seats.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold text-brand-navy/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-brand-navy" /> Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-brand-coral" /> 24h Holds
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E8E2D5]" /> Open
            </span>
          </div>
        </div>

        <div className="divide-y divide-brand-stone/20">
          {occupancyRows.map((r) => {
            const cap = Math.max(1, r.capacity);
            const confirmedPct = Math.min(100, (r.confirmed_places / cap) * 100);
            const holdPct = Math.min(100 - confirmedPct, (r.active_holds / cap) * 100);
            const openSeats = Math.max(0, r.capacity - r.confirmed_places - r.active_holds);
            const fillPct = Math.round((r.confirmed_places / cap) * 100);

            return (
              <div
                key={r.mingle_id}
                className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-5"
              >
                {/* Left: Clean single-line title + date/venue */}
                <div className="sm:w-64 shrink-0 min-w-0">
                  <p className="text-sm font-bold text-brand-navy truncate" title={r.title}>
                    {r.title}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {formatDayMonth(r.event_date)}
                    {r.venue_name ? ` · ${r.venue_name}` : ""}
                  </p>
                </div>

                {/* Middle: Smooth stacked occupancy bar */}
                <div
                  className="flex-1 h-3 rounded-full bg-[#EDE7DC] overflow-hidden flex"
                  title={`${r.confirmed_places} confirmed, ${r.active_holds} on 24h hold, ${openSeats} open (capacity ${r.capacity})`}
                >
                  {confirmedPct > 0 && (
                    <div
                      className="h-full bg-brand-navy transition-all"
                      style={{ width: `${confirmedPct}%` }}
                    />
                  )}
                  {holdPct > 0 && (
                    <div
                      className="h-full bg-brand-coral transition-all"
                      style={{ width: `${holdPct}%` }}
                    />
                  )}
                </div>

                {/* Right: Exact seats & percentage */}
                <div className="sm:w-28 shrink-0 flex items-center sm:justify-end gap-2 tabular-nums text-xs">
                  <span className="font-bold text-brand-navy">
                    {r.confirmed_places} / {r.capacity}
                  </span>
                  <span
                    className={`w-10 text-right font-semibold ${
                      r.is_at_risk ? "text-brand-coral" : "text-muted-foreground"
                    }`}
                  >
                    {fillPct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. Clean 7-Column Performance Ledger */}
      <div
        role="region"
        aria-label="Mingle operational and financial performance"
        tabIndex={0}
        className="overflow-x-auto rounded-3xl border border-brand-navy/10 bg-white shadow-2xs"
      >
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 z-10 border-b border-brand-stone/30 bg-[#FBF8F3] text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-5 py-3.5 text-brand-navy">Mingle</th>
              <th className="px-4 py-3.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort("event_date")}
                  className="inline-flex items-center gap-1 uppercase tracking-wider font-bold hover:text-brand-navy cursor-pointer"
                >
                  Date <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-4 py-3.5 whitespace-nowrap">Status</th>
              <th className="px-4 py-3.5 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort("occupancy")}
                  className="inline-flex items-center gap-1 uppercase tracking-wider font-bold hover:text-brand-navy cursor-pointer"
                >
                  Occupancy <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-4 py-3.5 text-right whitespace-nowrap">No-Shows</th>
              <th className="px-4 py-3.5 text-right whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => toggleSort("net_contribution")}
                  className="inline-flex items-center gap-1 uppercase tracking-wider font-bold hover:text-brand-navy cursor-pointer"
                >
                  Net Revenue <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-5 py-3.5 text-right whitespace-nowrap">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-stone/20 tabular-nums">
            {sortedRows.map((row) => {
              const fillPct =
                row.capacity > 0
                  ? Math.min(100, Math.round((row.confirmed_places / row.capacity) * 100))
                  : 0;
              const noShows = row.known_no_show_count ?? 0;

              return (
                <tr key={row.mingle_id} className="hover:bg-[#FBF8F3]/60 transition-colors">
                  <th scope="row" className="px-5 py-4 font-semibold text-brand-navy max-w-xs">
                    <p className="text-sm font-bold text-brand-navy leading-snug">{row.title}</p>
                    {row.venue_name && (
                      <p className="text-xs font-normal text-muted-foreground mt-0.5">
                        {row.venue_name}
                      </p>
                    )}
                  </th>

                  <td className="px-4 py-4 whitespace-nowrap text-brand-navy font-medium">
                    {formatShortDate(row.event_date)}
                  </td>

                  <td className="px-4 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase whitespace-nowrap ${
                          row.status === "completed"
                            ? "bg-emerald-50 text-emerald-700"
                            : row.status === "published"
                            ? "bg-brand-blue/10 text-brand-blue"
                            : "bg-stone-100 text-stone-600"
                        }`}
                      >
                        {row.status === "completed" && <CheckCircle2 className="w-3 h-3" />}
                        {row.status === "completed" ? "Completed" : row.status}
                      </span>
                      {row.is_at_risk && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-coral/12 px-2 py-0.5 text-[10px] font-bold text-brand-coral whitespace-nowrap">
                          At Risk
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-4 whitespace-nowrap">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <div className="w-20 h-2 rounded-full bg-[#EDE7DC] overflow-hidden shrink-0">
                          <div
                            className={`h-full rounded-full ${
                              row.is_at_risk ? "bg-brand-coral" : "bg-brand-navy"
                            }`}
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                        <span className="font-bold text-brand-navy">
                          {row.confirmed_places} / {row.capacity}
                        </span>
                        <span className="text-[11px] text-muted-foreground">{fillPct}%</span>
                      </div>
                      {(row.active_holds > 0 || row.waitlist_count > 0) && (
                        <div className="flex items-center gap-2 text-[11px]">
                          {row.active_holds > 0 && (
                            <span className="font-semibold text-brand-coral">
                              {row.active_holds} on 24h hold
                            </span>
                          )}
                          {row.waitlist_count > 0 && (
                            <span className="text-muted-foreground">
                              {row.waitlist_count} waitlisted
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-4 text-right whitespace-nowrap">
                    {noShows > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-brand-coral/12 px-2.5 py-0.5 text-[11px] font-bold text-brand-coral">
                        {noShows}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </td>

                  <td className="px-4 py-4 text-right whitespace-nowrap">
                    <div className="font-bold text-sm text-brand-navy">
                      £{row.financials.net_contribution}
                    </div>
                    {row.avg_experience_rating != null && (
                      <div className="inline-flex items-center justify-end gap-1 text-[11px] font-semibold text-muted-foreground mt-0.5">
                        <Star className="w-3 h-3 fill-brand-coral text-brand-coral" />
                        {row.avg_experience_rating.toFixed(1)}
                      </div>
                    )}
                  </td>

                  <td className="px-5 py-4 text-right whitespace-nowrap">
                    <Link
                      href={`/admin/mingles?inspect=${row.mingle_id}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-brand-navy/15 bg-white px-3 py-1.5 text-xs font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral transition-colors"
                    >
                      Roster
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
