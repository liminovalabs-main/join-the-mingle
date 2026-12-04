"use client";

import * as React from "react";
import { Loader2, RefreshCw, Repeat } from "lucide-react";
import { AnalyticsCohortsData, AnalyticsVenueRankingRow } from "@/types/admin";
import { getAdminVenues, getAnalyticsCohorts } from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import {
  DashboardFilterBar,
  DashboardFilterState,
} from "@/components/admin/dashboard/dashboard-filter-bar";
import { CohortsVenuesTab } from "@/components/admin/dashboard/cohorts-venues-tab";
import { Button } from "@/components/ui/button";

export default function AdminCohortsVenuesPage() {
  const [filters, setFilters] = React.useState<DashboardFilterState>({
    days: "90",
    venueId: "",
    experienceType: "",
  });
  const [cohorts, setCohorts] = React.useState<AnalyticsCohortsData | null>(null);
  const [venueRankings, setVenueRankings] = React.useState<AnalyticsVenueRankingRow[]>([]);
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
        const [res, venuesRes] = await Promise.all([
          getAnalyticsCohorts(params),
          getAdminVenues().catch(() => ({ success: false, results: [] })),
        ]);
        setCohorts(res.cohorts || null);
        setVenueRankings(res.venue_rankings || []);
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
    loadData(cohorts !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral">
            <Repeat className="w-3.5 h-3.5" />
            Executive Intelligence &bull; Read-Only
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            Retention &amp; Venue Payouts
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Repeat attendance cohorts, mutual connections, review ratings, and venue payout ledger.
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

      <DashboardFilterBar filters={filters} venues={venues} onChange={setFilters} />

      {loading && !cohorts ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      ) : (
        <CohortsVenuesTab cohorts={cohorts} venueRankings={venueRankings} />
      )}
    </div>
  );
}
