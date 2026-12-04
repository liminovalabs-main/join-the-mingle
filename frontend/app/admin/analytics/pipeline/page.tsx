"use client";

import * as React from "react";
import { CalendarRange, Loader2, RefreshCw } from "lucide-react";
import { AnalyticsPipeline } from "@/types/admin";
import { getAdminVenues, getAnalyticsPipeline } from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import {
  DashboardFilterBar,
  DashboardFilterState,
} from "@/components/admin/dashboard/dashboard-filter-bar";
import { ForwardPipelineTab } from "@/components/admin/dashboard/forward-pipeline-tab";
import { Button } from "@/components/ui/button";

export default function AdminPipelinePage() {
  const [filters, setFilters] = React.useState<DashboardFilterState>({
    days: "30",
    venueId: "",
    experienceType: "",
  });
  const [pipeline, setPipeline] = React.useState<AnalyticsPipeline | null>(null);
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
        const [pipeRes, venuesRes] = await Promise.all([
          getAnalyticsPipeline(params),
          getAdminVenues().catch(() => ({ success: false, results: [] })),
        ]);
        setPipeline(pipeRes);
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
    loadData(pipeline !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral">
            <CalendarRange className="w-3.5 h-3.5" />
            Executive Intelligence &bull; Read-Only
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            7 / 14 / 30-Day Forward Pipeline
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Upcoming seat capacity, 24-hour invitation holds, At-Risk mingles, and trust queues.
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

      {loading && !pipeline ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      ) : (
        <ForwardPipelineTab pipeline={pipeline} />
      )}
    </div>
  );
}
