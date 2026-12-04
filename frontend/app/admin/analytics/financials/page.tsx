"use client";

import * as React from "react";
import { Loader2, PoundSterling, RefreshCw } from "lucide-react";
import { AnalyticsFinancials } from "@/types/admin";
import { getAdminVenues, getAnalyticsFinancials } from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import {
  DashboardFilterBar,
  DashboardFilterState,
} from "@/components/admin/dashboard/dashboard-filter-bar";
import { FinancialPnlTab } from "@/components/admin/dashboard/financial-pnl-tab";
import { Button } from "@/components/ui/button";

export default function AdminFinancialsPage() {
  const [filters, setFilters] = React.useState<DashboardFilterState>({
    days: "30",
    venueId: "",
    experienceType: "",
  });
  const [financials, setFinancials] = React.useState<AnalyticsFinancials | null>(null);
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
        const [finRes, venuesRes] = await Promise.all([
          getAnalyticsFinancials(params),
          getAdminVenues().catch(() => ({ success: false, results: [] })),
        ]);
        setFinancials(finRes);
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
    loadData(financials !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  const handleExportCsv = () => {
    if (typeof window === "undefined" || !financials) return;
    const rows = [
      ["P&L Line Item", "Amount (GBP)"],
      ["Gross Ticket Value", financials.gross_ticket_value],
      ["Booking Fee Revenue", financials.fee_revenue],
      ["Referral Discount Cost", financials.referral_discount_cost],
      ["Venue Commission (Platform)", financials.venue_commission],
      ["Venue Payout Owed", financials.venue_payout_owed],
      ["Platform Gross Revenue", financials.platform_gross_revenue],
      ["Stripe Processing Fees", financials.stripe_fees],
      ["UK Output VAT", financials.output_vat],
      ["Net Contribution", financials.net_contribution],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mingler-uk-pnl-bridge-${new Date().toISOString().slice(0, 10)}.csv`;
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
            <PoundSterling className="w-3.5 h-3.5" />
            Executive Intelligence &bull; Read-Only
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            Financial P&amp;L Bridge
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Gross ticket value to net contribution waterfall, Stripe fees, venue payouts, and UK VAT.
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

      {loading && !financials ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      ) : (
        <FinancialPnlTab financials={financials} />
      )}
    </div>
  );
}
