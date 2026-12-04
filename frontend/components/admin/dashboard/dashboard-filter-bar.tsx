"use client";

import * as React from "react";
import { Calendar, Download, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface DashboardFilterState {
  days: string;
  venueId: string;
  experienceType: string;
}

interface DashboardFilterBarProps {
  filters: DashboardFilterState;
  venues: Array<{ id: string; name: string }>;
  onChange: (next: DashboardFilterState) => void;
  onExportCsv?: () => void;
}

const PERIOD_OPTIONS = [
  { label: "7D", value: "7" },
  { label: "30D", value: "30" },
  { label: "90D", value: "90" },
  { label: "YTD", value: "ytd" },
  { label: "All Time", value: "all" },
];

const CATEGORY_OPTIONS = [
  { label: "All Categories", value: "" },
  { label: "Dinner Parties", value: "dinner" },
  { label: "Cocktail Evenings", value: "cocktails" },
  { label: "Wine Tastings", value: "wine_tasting" },
  { label: "Creative & Art", value: "art" },
  { label: "Culinary & Cooking", value: "cooking" },
  { label: "Fitness & Outdoors", value: "fitness" },
];

export function DashboardFilterBar({
  filters,
  venues,
  onChange,
  onExportCsv,
}: DashboardFilterBarProps) {
  return (
    <div className="rounded-2xl border border-brand-navy/10 bg-white p-3.5 sm:p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      {/* Period Segmented Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
          <Calendar className="w-3.5 h-3.5 text-brand-coral" />
          Horizon
        </span>
        <div className="inline-flex rounded-xl bg-[#FBF8F3] p-1 border border-border/60">
          {PERIOD_OPTIONS.map((opt) => {
            const active = filters.days === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange({ ...filters, days: opt.value })}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? "bg-brand-navy text-brand-ivory shadow-2xs"
                    : "text-brand-navy/70 hover:text-brand-navy"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Venue, Category & Export */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          <Filter className="w-3.5 h-3.5" />
        </div>

        <select
          aria-label="Filter by venue"
          value={filters.venueId}
          onChange={(e) => onChange({ ...filters, venueId: e.target.value })}
          className="h-9 rounded-xl border border-border/80 bg-[#FBF8F3]/60 px-3 text-xs font-semibold text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-coral/30 cursor-pointer"
        >
          <option value="">All Partner Venues</option>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by experience category"
          value={filters.experienceType}
          onChange={(e) => onChange({ ...filters, experienceType: e.target.value })}
          className="h-9 rounded-xl border border-border/80 bg-[#FBF8F3]/60 px-3 text-xs font-semibold text-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-coral/30 cursor-pointer"
        >
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>

        {onExportCsv && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onExportCsv}
            className="h-9 rounded-xl border-brand-navy/20 text-xs font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Export CSV
          </Button>
        )}
      </div>
    </div>
  );
}
