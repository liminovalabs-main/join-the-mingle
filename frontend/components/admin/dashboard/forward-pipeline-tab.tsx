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
import { AlertTriangle, ArrowUpRight, Flag, ShieldAlert, UserCheck, UserX } from "lucide-react";
import { AnalyticsPipeline } from "@/types/admin";

export function ForwardPipelineTab({ pipeline }: { pipeline: AnalyticsPipeline | null }) {
  const canRenderCharts = typeof window !== "undefined" && "ResizeObserver" in window;

  if (!pipeline) {
    return (
      <div className="rounded-3xl border border-border/70 bg-white p-10 text-center text-sm text-muted-foreground">
        No forward pipeline data available.
      </div>
    );
  }

  const windows = pipeline.windows || [
    {
      horizon: "Next 7 Days",
      days: 7,
      mingles_count: 0,
      total_capacity: 0,
      confirmed_places: 0,
      active_holds: 0,
      open_places: 0,
      waitlist_count: 0,
    },
    {
      horizon: "Next 14 Days",
      days: 14,
      mingles_count: 0,
      total_capacity: 0,
      confirmed_places: 0,
      active_holds: 0,
      open_places: 0,
      waitlist_count: 0,
    },
    {
      horizon: "Next 30 Days",
      days: 30,
      mingles_count: 0,
      total_capacity: 0,
      confirmed_places: 0,
      active_holds: 0,
      open_places: 0,
      waitlist_count: 0,
    },
  ];

  const trustCards = [
    {
      label: "Pending DOB reviews",
      value: pipeline.pending_admin_identity_reviews,
      icon: <UserCheck className="w-4 h-4 text-amber-600" />,
    },
    {
      label: "Name discrepancy flags",
      value: pipeline.name_discrepancy_flags,
      icon: <ShieldAlert className="w-4 h-4 text-brand-blue" />,
    },
    {
      label: "Open safety reports",
      value: pipeline.open_safety_reports,
      icon: <Flag className="w-4 h-4 text-brand-coral" />,
    },
    {
      label: "Suspended / Blocked",
      value: pipeline.suspended_users + pipeline.blocked_users,
      icon: <UserX className="w-4 h-4 text-brand-navy" />,
    },
  ];

  return (
    <div className="space-y-6 text-left">
      {/* Horizon Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {windows.map((w) => {
          const fillPct =
            w.total_capacity > 0 ? Math.round((w.confirmed_places / w.total_capacity) * 100) : 0;
          return (
            <div
              key={w.horizon}
              className="rounded-2xl border border-brand-navy/10 bg-white p-5 shadow-2xs space-y-3 tabular-nums"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-brand-coral">
                  {w.horizon}
                </span>
                <span className="rounded-full bg-[#FBF8F3] px-2.5 py-0.5 text-[11px] font-bold text-brand-navy">
                  {w.mingles_count} {w.mingles_count === 1 ? "mingle" : "mingles"}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <p className="font-heading text-2xl font-extrabold text-brand-navy">
                  {w.confirmed_places}{" "}
                  <span className="text-sm font-medium text-muted-foreground">
                    / {w.total_capacity} seats
                  </span>
                </p>
                <span className="text-xs font-bold text-emerald-700">{fillPct}% filled</span>
              </div>
              <div className="h-2 rounded-full bg-brand-ivory overflow-hidden">
                <div
                  className="h-full rounded-full bg-brand-navy transition-all"
                  style={{ width: `${Math.min(100, fillPct)}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>24h holds: {w.active_holds}</span>
                <span>Open: {w.open_places}</span>
                <span>Waitlist: {w.waitlist_count}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Grouped Forward Capacity Bar Chart */}
      <div className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-extrabold text-brand-navy">
              7 / 14 / 30-Day Forward Seat Pipeline
            </h3>
            <p className="text-xs text-muted-foreground">
              Confirmed occupancy vs. 24-hour invitation holds and remaining open inventory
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
              <span className="w-2.5 h-2.5 rounded-full bg-[#5478A8]" /> Open Seats
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          {canRenderCharts ? (
            <ResponsiveContainer width="100%" height={250} minWidth={240} minHeight={200}>
              <BarChart data={windows} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D5" vertical={false} />
                <XAxis
                  dataKey="horizon"
                  tick={{ fontSize: 12, fill: "#101B2D", fontWeight: 700 }}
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
                <Bar dataKey="confirmed_places" name="Confirmed Places" fill="#101B2D" radius={[6, 6, 0, 0]} barSize={28} />
                <Bar dataKey="active_holds" name="24h Invite Holds" fill="#F59E0B" radius={[6, 6, 0, 0]} barSize={28} />
                <Bar dataKey="open_places" name="Open Places" fill="#5478A8" radius={[6, 6, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          ) : null}
        </div>
      </div>

      {/* At-Risk Mingles Watchlist */}
      {pipeline.at_risk_mingles && pipeline.at_risk_mingles.length > 0 && (
        <div className="rounded-3xl border border-amber-300 bg-white p-6 space-y-3">
          <div className="flex items-center gap-2 text-amber-800">
            <AlertTriangle className="w-4 h-4" />
            <h3 className="font-heading text-sm font-extrabold uppercase tracking-wider">
              At-Risk Mingles Requiring Founder Decision
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pipeline.at_risk_mingles.map((m) => (
              <div
                key={m.mingle_id}
                className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 text-xs space-y-1.5 tabular-nums flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="font-bold text-brand-navy text-sm">{m.title}</p>
                  <p className="text-muted-foreground">
                    {m.venue_name} &bull; {m.event_date}
                  </p>
                  <p className="font-semibold text-amber-900 pt-1">
                    Confirmed: {m.confirmed_places} / Min required: {m.min_attendance} (Holds:{" "}
                    {m.active_holds})
                  </p>
                </div>
                <Link
                  href={`/admin/mingles?inspect=${m.mingle_id}`}
                  className="inline-flex items-center gap-1 shrink-0 rounded-xl bg-white border border-amber-300 px-3 py-1.5 text-[11px] font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral transition-colors"
                >
                  Manage Event
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Trust, Identity & Moderation Queue Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {trustCards.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-brand-navy/10 bg-white p-5 shadow-2xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {item.label}
              </span>
              {item.icon}
            </div>
            <p className="mt-2.5 font-heading text-2xl font-extrabold text-brand-navy tabular-nums">
              {item.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
