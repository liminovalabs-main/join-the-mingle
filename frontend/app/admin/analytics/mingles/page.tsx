"use client";

import * as React from "react";
import { BarChart3, Loader2, RefreshCw } from "lucide-react";
import { AnalyticsMingleRow } from "@/types/admin";
import { getAdminVenues, getAnalyticsMingles } from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import {
  DashboardFilterBar,
  DashboardFilterState,
} from "@/components/admin/dashboard/dashboard-filter-bar";
import { MinglePerformanceTab } from "@/components/admin/dashboard/mingle-performance-tab";
import { Button } from "@/components/ui/button";

export default function AdminMinglePerformancePage() {
  const [filters, setFilters] = React.useState<DashboardFilterState>({
    days: "30",
    venueId: "",
    experienceType: "",
  });
  const [rows, setRows] = React.useState<AnalyticsMingleRow[]>([]);
  const [venues, setVenues] = React.useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const loadData = React.useCallback(
    async (isSilent = false) => {
      if (!isSilent) setLoading(true);
      else setRefreshing(true);
      setErrorMsg(null);

      const params = {
        days: filters.days,
        ...(filters.venueId ? { venue_id: filters.venueId } : {}),
        ...(filters.experienceType ? { experience_type: filters.experienceType } : {}),
      };

      try {
        const [minglesRes, venuesRes] = await Promise.all([
          getAnalyticsMingles(params),
          getAdminVenues().catch(() => ({ success: false, results: [] })),
        ]);
        setRows(minglesRes.mingles || []);
        setVenues((venuesRes.results || []).map((v) => ({ id: v.id, name: v.name })));
      } catch (err: unknown) {
        setErrorMsg(extractErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filters.days, filters.venueId, filters.experienceType]
  );

  React.useEffect(() => {
    loadData(rows.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  const handleExportCsv = () => {
    if (typeof window === "undefined") return;
    const headers = [
      "Mingle Title",
      "Venue",
      "Date",
      "Status",
      "Booking Records",
      "Unique People",
      "Confirmed Places",
      "Capacity",
      "Known No-Shows",
      "24h Holds",
      "Waitlist",
      "Avg Experience Rating",
      "Gross Ticket Value (GBP)",
      "Platform Gross Revenue (GBP)",
      "Net Contribution (GBP)",
    ];
    const lines = rows.map((r) =>
      [
        `"${r.title.replace(/"/g, '""')}"`,
        `"${(r.venue_name || "").replace(/"/g, '""')}"`,
        r.event_date,
        r.status,
        r.booking_records,
        r.unique_people,
        r.confirmed_places,
        r.capacity,
        r.known_no_show_count ?? 0,
        r.active_holds,
        r.waitlist_count,
        r.avg_experience_rating != null ? r.avg_experience_rating.toFixed(2) : "",
        r.financials.gross_ticket_value,
        r.financials.platform_gross_revenue,
        r.financials.net_contribution,
      ].join(",")
    );
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mingler-mingle-performance-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral">
            <BarChart3 className="w-3.5 h-3.5" />
            Executive Intelligence &bull; Read-Only
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            Mingle Performance
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Per-event occupancy, 24h invitation holds, audited Known No-Shows, and unit economics.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => loadData(true)}
          disabled={refreshing}
          className="rounded-xl border-brand-navy/20 bg-white text-brand-navy hover:border-brand-coral hover:text-brand-coral h-10 px-4 text-xs font-bold self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-destructive/10 border border-destructive/20 p-4 text-xs text-destructive font-medium">
          {errorMsg}
        </div>
      )}

      <DashboardFilterBar
        filters={filters}
        venues={venues}
        onChange={setFilters}
        onExportCsv={handleExportCsv}
      />

      {loading && rows.length === 0 ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      ) : (
        <MinglePerformanceTab rows={rows} />
      )}
    </div>
  );
}
