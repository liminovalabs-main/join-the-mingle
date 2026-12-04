"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Flag,
  Loader2,
  Mail,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { AdminActionCenterCounts, AnalyticsOverview } from "@/types/admin";
import {
  getAdminActionCenter,
  getAdminVenues,
  getAnalyticsOverview,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import {
  DashboardFilterBar,
  DashboardFilterState,
} from "@/components/admin/dashboard/dashboard-filter-bar";
import { OverviewTab } from "@/components/admin/dashboard/overview-tab";
import { Button } from "@/components/ui/button";

export default function AdminOverviewPage() {
  const [filters, setFilters] = React.useState<DashboardFilterState>({
    days: "30",
    venueId: "",
    experienceType: "",
  });
  const [overview, setOverview] = React.useState<AnalyticsOverview | null>(null);
  const [actionCounts, setActionCounts] = React.useState<AdminActionCenterCounts | null>(null);
  const [venues, setVenues] = React.useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = React.useState(true);
  const [refreshing, setRefreshing] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const loadData = React.useCallback(
    async (isSilent = false) => {
      if (!isSilent) setLoading(true);
      else setRefreshing(true);
      setErrorMsg(null);

      const analyticsParams = {
        days: filters.days,
        ...(filters.venueId ? { venue_id: filters.venueId } : {}),
        ...(filters.experienceType ? { experience_type: filters.experienceType } : {}),
      };

      try {
        const [overviewRes, actionRes, venuesRes] = await Promise.all([
          getAnalyticsOverview(analyticsParams),
          getAdminActionCenter().catch(() => null),
          getAdminVenues().catch(() => ({ success: false, results: [] })),
        ]);
        setOverview(overviewRes);
        if (actionRes?.counts) setActionCounts(actionRes.counts);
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
    loadData(overview !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadData]);

  const handleExportCsv = () => {
    if (typeof window === "undefined" || !overview) return;
    const rows = [
      ["Metric", "Value"],
      ["Active Members", String(overview.active_members)],
      ["Verified Members", String(overview.verified_members)],
      ["Completed Mingles", String(overview.completed_mingles)],
      ["Presumed Attendees", String(overview.presumed_attendees)],
      ["Known No-Shows", String(overview.known_no_show_count ?? 0)],
      ["Average Group Size", String(overview.average_group_size)],
      ["Gross Ticket Value (GBP)", overview.financials.gross_ticket_value],
      ["Platform Gross Revenue (GBP)", overview.financials.platform_gross_revenue],
      ["Venue Payout Owed (GBP)", overview.financials.venue_payout_owed],
      ["Stripe Fees (GBP)", overview.financials.stripe_fees],
      ["Output VAT (GBP)", overview.financials.output_vat],
      ["Net Contribution (GBP)", overview.financials.net_contribution],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mingler-executive-overview-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const actionItems = actionCounts
    ? [
        {
          label: "At-Risk Mingles",
          count: actionCounts.at_risk_mingles,
          href: "/admin/analytics/pipeline",
          icon: <AlertTriangle className="w-4 h-4 text-amber-600" />,
          tone: "amber",
        },
        {
          label: "Venue & Proposal Queue",
          count: actionCounts.pending_venues + actionCounts.pending_mingle_proposals,
          href: "/admin/venues",
          icon: <Building2 className="w-4 h-4 text-brand-blue" />,
          tone: "blue",
        },
        {
          label: "Pending KYC Reviews",
          count: actionCounts.pending_identity_reviews,
          href: "/admin/members",
          icon: <ShieldAlert className="w-4 h-4 text-brand-navy" />,
          tone: "navy",
        },
        {
          label: "Open Safety Reports",
          count: actionCounts.open_safety_reports,
          href: "/admin/trust-safety",
          icon: <Flag className="w-4 h-4 text-brand-coral" />,
          tone: "coral",
        },
        {
          label: "New Partner / Support",
          count: actionCounts.new_partner_enquiries + actionCounts.open_support_enquiries,
          href: "/admin/venues",
          icon: <Mail className="w-4 h-4 text-emerald-600" />,
          tone: "emerald",
        },
      ]
    : [];

  if (loading && !overview) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-brand-coral" />
          <p className="text-xs font-bold uppercase tracking-wider text-brand-navy/60">
            Loading Executive Overview…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral">
            <Sparkles className="w-3.5 h-3.5" />
            Executive Intelligence &bull; Read-Only
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            Founder Executive Overview
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Presumed-attendance occupancy, revenue velocity, and UK P&amp;L summary.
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

      {/* Compact Founder Action Center Strip */}
      {actionItems.length > 0 && (
        <div className="rounded-2xl border border-brand-navy/10 bg-white p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-navy/70">
              Founder Action Center &mdash; Live Operator Queues
            </span>
            <span className="text-[11px] text-muted-foreground">
              Click any queue to jump to Operator Management
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 tabular-nums">
            {actionItems.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className={`group rounded-xl border p-3 transition-all flex flex-col justify-between gap-1.5 ${
                  item.count > 0
                    ? "border-brand-coral/25 bg-[#FBF8F3]/70 hover:border-brand-coral"
                    : "border-brand-navy/10 bg-white hover:border-brand-navy/25"
                }`}
              >
                <div className="flex items-center justify-between">
                  {item.icon}
                  <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-brand-coral transition-colors" />
                </div>
                <div>
                  <p className="font-heading text-xl font-extrabold text-brand-navy">
                    {item.count}
                  </p>
                  <p className="text-[11px] font-semibold text-muted-foreground leading-snug">
                    {item.label}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <DashboardFilterBar
        filters={filters}
        venues={venues}
        onChange={setFilters}
        onExportCsv={handleExportCsv}
      />

      <OverviewTab overview={overview} />
    </div>
  );
}
