"use client";

import * as React from "react";
import {
  Clock,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Ticket,
  UserCheck,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { AdminBookingItem, AdminBookingsSummary } from "@/types/admin";
import {
  extendBookingHold,
  getAdminBookings,
  overrideBookingRefund,
  toggleBookingNoShow,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import { Button } from "@/components/ui/button";

export default function AdminBookingsPage() {
  const [bookings, setBookings] = React.useState<AdminBookingItem[]>([]);
  const [summary, setSummary] = React.useState<AdminBookingsSummary | null>(null);
  const [statusFilter, setStatusFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [auditReason, setAuditReason] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await getAdminBookings({
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search.trim() ? { q: search.trim() } : {}),
      });
      setBookings(res.results || []);
      setSummary(res.summary || null);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggleNoShow = async (b: AdminBookingItem) => {
    const next = !b.is_known_no_show;
    const reason =
      auditReason.trim() ||
      (next ? "Confirmed did not attend by venue host" : "Known No-Show cleared by operator");
    setBusyId(b.id);
    try {
      await toggleBookingNoShow(b.id, next, reason);
      toast.success(next ? "Marked as Known No-Show & reconciled referrals" : "No-Show cleared");
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleExtendHold = async (b: AdminBookingItem) => {
    setBusyId(b.id);
    try {
      await extendBookingHold(
        b.id,
        24,
        auditReason.trim() || "Operator extended 24h invitation hold"
      );
      toast.success("Extended invitation hold by +24 hours");
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRefundOverride = async (b: AdminBookingItem) => {
    const reason = auditReason.trim();
    if (!reason) {
      toast.error("Enter a mandatory audit reason above before issuing an exception refund.");
      return;
    }
    setBusyId(b.id);
    try {
      await overrideBookingRefund(b.id, reason);
      toast.success("Manual exception refund recorded in Audit Log");
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const kpis = summary
    ? [
        { label: "Booking Records", value: summary.total_records },
        { label: "Unique People", value: summary.unique_people },
        { label: "Confirmed Places", value: summary.confirmed_places },
        { label: "Active 24h Holds", value: summary.active_holds },
        { label: "Known No-Shows", value: summary.known_no_shows },
        { label: "Waitlist Total", value: summary.waitlist_total },
      ]
    : [];

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral">
            <Ticket className="w-3.5 h-3.5" />
            Operator Management
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            Bookings, 24h Holds &amp; Waitlist
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Inspect every seat ledger entry, extend 24-hour invitation holds, flag audited Known
            No-Shows, or issue manual exception refunds.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={loadData}
          className="rounded-xl border-brand-navy/20 bg-white text-xs font-bold h-10 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Summary KPI Strip */}
      {kpis.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
          {kpis.map((k) => (
            <div
              key={k.label}
              className="rounded-2xl border border-brand-navy/10 bg-white p-4 shadow-2xs"
            >
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {k.label}
              </p>
              <p className="font-heading text-2xl font-extrabold text-brand-navy mt-1">
                {k.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Search, Filter & Mandatory Audit Reason */}
      <div className="rounded-2xl bg-white border border-brand-navy/10 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search guest name, email, or experience title…"
              className="w-full h-9 rounded-xl border border-border pl-9 pr-3 text-xs bg-[#FBF8F3]/50"
            />
          </div>
          <select
            aria-label="Filter bookings by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-xl border border-border px-3 text-xs font-semibold bg-[#FBF8F3]/50"
          >
            <option value="">All Statuses</option>
            <option value="confirmed">Confirmed / Settled</option>
            <option value="holds">Active 24h Holds</option>
            <option value="no_show">Known No-Shows</option>
            <option value="refunded">Refunded</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <input
          value={auditReason}
          onChange={(e) => setAuditReason(e.target.value)}
          placeholder="Operator audit reason (required for Manual Exception Refunds, logged to Immutable Admin Audit Log)…"
          className="w-full h-9 rounded-xl border border-brand-navy/15 px-3 text-xs bg-[#FBF8F3]/40"
        />
      </div>

      {/* Bookings Ledger Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-brand-navy/10 bg-white shadow-2xs">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="border-b border-brand-stone/30 bg-[#FBF8F3] text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3.5 font-bold text-brand-navy">Guest</th>
                <th className="px-3 py-3.5">Mingle</th>
                <th className="px-3 py-3.5">Status</th>
                <th className="px-3 py-3.5 text-right">Seats</th>
                <th className="px-3 py-3.5 text-right">Total</th>
                <th className="px-3 py-3.5">Hold / No-Show</th>
                <th className="px-4 py-3.5 text-right">Operator Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-stone/20 tabular-nums">
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    No bookings found matching the current filters.
                  </td>
                </tr>
              ) : (
                bookings.map((b) => {
                  const isSettled =
                    b.status === "confirmed" || b.status === "paid" || b.status === "completed";
                  const isHold =
                    b.status === "pending" ||
                    b.status === "pending_guest_verification" ||
                    b.status === "checkout_pending" ||
                    b.status === "provisional_hold";
                  return (
                    <tr key={b.id} className="hover:bg-[#FBF8F3]/60 transition-colors">
                      <th scope="row" className="px-4 py-3.5 font-semibold text-brand-navy">
                        <div>{b.display_name || b.invited_email || b.email}</div>
                        <div className="text-[11px] font-normal text-muted-foreground">
                          {b.email || b.invited_email}
                        </div>
                      </th>
                      <td className="px-3 py-3.5">
                        <div className="font-semibold text-brand-navy">{b.mingle_title}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {b.venue_name} &bull; {b.mingle_date}
                        </div>
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            isSettled
                              ? "bg-emerald-50 text-emerald-700"
                              : isHold
                              ? "bg-amber-100 text-amber-800"
                              : "bg-stone-100 text-stone-700"
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-right font-semibold">{b.places_booked}</td>
                      <td className="px-3 py-3.5 text-right font-bold text-brand-navy">
                        £{b.total_amount}
                      </td>
                      <td className="px-3 py-3.5">
                        {b.is_known_no_show ? (
                          <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            Known No-Show
                          </span>
                        ) : b.hold_expires_at ? (
                          <span className="text-[11px] text-amber-800">
                            Expires {new Date(b.hold_expires_at).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isSettled && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === b.id}
                              onClick={() => handleToggleNoShow(b)}
                              className="h-8 rounded-lg text-[11px] font-bold"
                            >
                              {b.is_known_no_show ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                                  Clear No-Show
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5 mr-1 text-rose-600" />
                                  No-Show
                                </>
                              )}
                            </Button>
                          )}
                          {isHold && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === b.id}
                              onClick={() => handleExtendHold(b)}
                              className="h-8 rounded-lg text-[11px] font-bold border-amber-300 text-amber-800"
                            >
                              <Clock className="w-3.5 h-3.5 mr-1" />
                              +24h
                            </Button>
                          )}
                          {isSettled && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === b.id}
                              onClick={() => handleRefundOverride(b)}
                              className="h-8 rounded-lg text-[11px] font-bold border-rose-200 text-rose-700 hover:bg-rose-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5 mr-1" />
                              Refund
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
