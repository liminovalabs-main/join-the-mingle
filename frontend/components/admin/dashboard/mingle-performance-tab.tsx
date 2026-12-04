"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, ArrowUpDown, CheckCircle2, ExternalLink, Star } from "lucide-react";
import { AnalyticsMingleRow } from "@/types/admin";

type SortKey = "event_date" | "occupancy" | "net_contribution";

export function MinglePerformanceTab({ rows }: { rows: AnalyticsMingleRow[] }) {
  const canRenderCharts = typeof window !== "undefined" && "ResizeObserver" in window;
  const [sortKey, setSortKey] = React.useState<SortKey>("event_date");
  const [sortAsc, setSortAsc] = React.useState(false);

  if (!rows.length) {
    return (
      <div className="rounded-3xl border border-border/70 bg-white p-10 text-center text-sm text-muted-foreground">
        No mingle analytics records match the current filters.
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

  const chartData = sortedRows.slice(0, 8).map((r) => ({
    name: r.title.length > 22 ? `${r.title.slice(0, 22)}…` : r.title,
    Confirmed: r.confirmed_places,
    "24h Holds": r.active_holds,
    Open: Math.max(0, r.capacity - r.confirmed_places - r.active_holds),
  }));

  const atRiskRows = rows.filter((r) => r.is_at_risk);

  return (
    <div className="space-y-6 text-left">
      {/* Event-Specific At-Risk Alert Banner (Addendum §4) */}
      {atRiskRows.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 space-y-1">
            <p className="font-bold text-sm">
              {atRiskRows.length} At-Risk {atRiskRows.length === 1 ? "Mingle" : "Mingles"} Below
              Minimum Confirmed Attendance
            </p>
            <p>
              Founder decision required before venue commitment deadline (no automatic cancellation):{" "}
              <strong>{atRiskRows.map((m) => m.title).join(" · ")}</strong>
            </p>
          </div>
        </div>
      )}

      {/* Horizontal Occupancy & Hold Chart */}
      <div className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-extrabold text-brand-navy">
              Experience Occupancy &amp; 24h Invitation Holds
            </h3>
            <p className="text-xs text-muted-foreground">
              Confirmed places (presumed attendance post-event) vs. active guest holds and open seats
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#101B2D]" /> Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> 24h Holds
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#E8E2D5]" /> Open
            </span>
          </div>
        </div>

        <div className="h-72 w-full">
          {canRenderCharts ? (
            <ResponsiveContainer width="100%" height={280} minWidth={260} minHeight={220}>
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: "#5A6577" }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={150}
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
                <Bar dataKey="Confirmed" stackId="cap" fill="#101B2D" barSize={20} />
                <Bar dataKey="24h Holds" stackId="cap" fill="#F59E0B" barSize={20} />
                <Bar dataKey="Open" stackId="cap" fill="#EFEAE0" radius={[0, 6, 6, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          ) : null}
        </div>
      </div>

      {/* Accessible Sticky-Header Breakdown Table (Addendum §2 Distinctions) */}
      <div
        role="region"
        aria-label="Mingle operational and financial performance"
        tabIndex={0}
        className="overflow-x-auto rounded-3xl border border-brand-navy/10 bg-white shadow-2xs"
      >
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 z-10 border-b border-brand-stone/30 bg-[#FBF8F3] text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-4 py-3.5 font-bold text-brand-navy">Mingle &amp; Venue</th>
              <th className="px-3 py-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("event_date")}
                  className="inline-flex items-center gap-1 font-bold hover:text-brand-navy cursor-pointer"
                >
                  Date <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-3 py-3.5">Status</th>
              <th className="px-3 py-3.5 text-right">Bookings</th>
              <th className="px-3 py-3.5 text-right">Unique People</th>
              <th className="px-3 py-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("occupancy")}
                  className="inline-flex items-center gap-1 font-bold hover:text-brand-navy cursor-pointer"
                >
                  Confirmed / Cap <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-3 py-3.5 text-right">24h Holds</th>
              <th className="px-3 py-3.5 text-right">Waitlist</th>
              <th className="px-3 py-3.5 text-right">No-Shows</th>
              <th className="px-3 py-3.5 text-right">Rating</th>
              <th className="px-3 py-3.5 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort("net_contribution")}
                  className="inline-flex items-center gap-1 font-bold hover:text-brand-navy cursor-pointer"
                >
                  Net Contribution <ArrowUpDown className="w-3 h-3" />
                </button>
              </th>
              <th className="px-4 py-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-stone/20 tabular-nums">
            {sortedRows.map((row) => {
              const fillPct =
                row.capacity > 0 ? Math.min(100, Math.round((row.confirmed_places / row.capacity) * 100)) : 0;
              return (
                <tr key={row.mingle_id} className="hover:bg-[#FBF8F3]/60 transition-colors">
                  <th scope="row" className="px-4 py-3.5 font-semibold text-brand-navy">
                    <div className="flex items-center gap-2">
                      <span>{row.title}</span>
                      {row.is_at_risk && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <AlertTriangle className="w-2.5 h-2.5" /> At-Risk
                        </span>
                      )}
                    </div>
                    {row.venue_name && (
                      <p className="text-[11px] font-normal text-muted-foreground mt-0.5">
                        {row.venue_name}
                      </p>
                    )}
                  </th>
                  <td className="px-3 py-3.5 whitespace-nowrap">{row.event_date}</td>
                  <td className="px-3 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        row.status === "completed"
                          ? "bg-emerald-50 text-emerald-700"
                          : row.status === "published"
                          ? "bg-brand-blue/10 text-brand-blue"
                          : "bg-stone-100 text-stone-600"
                      }`}
                    >
                      {row.status === "completed" && <CheckCircle2 className="w-3 h-3" />}
                      {row.status === "completed" ? "Completed (Presumed)" : row.status}
                    </span>
                  </td>
                  <td className="px-3 py-3.5 text-right">{row.booking_records}</td>
                  <td className="px-3 py-3.5 text-right">{row.unique_people}</td>
                  <td className="px-3 py-3.5">
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-2 rounded-full bg-brand-ivory overflow-hidden shrink-0">
                        <div
                          className={`h-full rounded-full ${
                            row.is_at_risk ? "bg-amber-500" : "bg-brand-navy"
                          }`}
                          style={{ width: `${fillPct}%` }}
                        />
                      </div>
                      <span className="font-semibold text-brand-navy">
                        {row.confirmed_places} / {row.capacity}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-right font-medium text-amber-700">
                    {row.active_holds}
                  </td>
                  <td className="px-3 py-3.5 text-right">{row.waitlist_count}</td>
                  <td className="px-3 py-3.5 text-right">
                    {(row.known_no_show_count ?? 0) > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        {row.known_no_show_count}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </td>
                  <td className="px-3 py-3.5 text-right">
                    {row.avg_experience_rating != null ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                        {row.avg_experience_rating.toFixed(1)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-3.5 text-right font-bold text-brand-navy">
                    £{row.financials.net_contribution}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <Link
                      href={`/admin/mingles?inspect=${row.mingle_id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-brand-navy/15 bg-white px-2.5 py-1 text-[11px] font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral transition-colors"
                    >
                      Manage Roster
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
