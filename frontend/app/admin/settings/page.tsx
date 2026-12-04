"use client";

import * as React from "react";
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Percent,
  RefreshCw,
  Search,
  Settings,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AdminAuditLogItem, PlatformSettingsMap } from "@/types/admin";
import {
  getAdminAuditLogs,
  getCommissionSettings,
  getSystemHealth,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import { PlatformCommissionCard } from "@/components/admin/platform-commission-card";
import { Button } from "@/components/ui/button";

export default function AdminSettingsPage() {
  const [tab, setTab] = React.useState<"commercial" | "health" | "audit">("commercial");
  const [settingsMap, setSettingsMap] = React.useState<PlatformSettingsMap | null>(null);
  const [health, setHealth] = React.useState<{
    status: string;
    components: { database: string; cache: string };
  } | null>(null);
  const [auditLogs, setAuditLogs] = React.useState<AdminAuditLogItem[]>([]);
  const [auditQuery, setAuditQuery] = React.useState("");
  const [loading, setLoading] = React.useState(true);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [commRes, healthRes, auditRes] = await Promise.all([
        getCommissionSettings().catch(() => null),
        getSystemHealth().catch(() => null),
        getAdminAuditLogs(auditQuery.trim() ? { q: auditQuery.trim() } : undefined).catch(() => ({
          success: false,
          results: [],
        })),
      ]);
      if (commRes?.settings) setSettingsMap(commRes.settings);
      setHealth(healthRes);
      setAuditLogs(auditRes.results || []);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [auditQuery]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral">
            <Settings className="w-3.5 h-3.5" />
            Operator Management
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            Settings, Health &amp; Audit Log
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Configure platform commission &amp; UK VAT rules, verify live database/cache health, and
            inspect the immutable operator audit trail.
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

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-brand-navy/10 overflow-x-auto">
        <button
          type="button"
          onClick={() => setTab("commercial")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "commercial"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <Percent className="w-3.5 h-3.5" />
          Commercial &amp; UK VAT
        </button>
        <button
          type="button"
          onClick={() => setTab("health")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "health"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          System Health &amp; Legal Gates
        </button>
        <button
          type="button"
          onClick={() => setTab("audit")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "audit"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          Immutable Audit Log ({auditLogs.length})
        </button>
      </div>

      {tab === "commercial" && (
        <div className="space-y-6">
          {settingsMap && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
              <div className="rounded-2xl bg-white border border-brand-navy/10 p-4">
                <p className="text-[11px] font-bold uppercase text-muted-foreground">
                  Guest Booking Fee
                </p>
                <p className="font-heading text-2xl font-extrabold text-brand-navy mt-1">
                  £{settingsMap.booking_fee}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-brand-navy/10 p-4">
                <p className="text-[11px] font-bold uppercase text-muted-foreground">
                  UK VAT Registration
                </p>
                <p className="font-heading text-2xl font-extrabold text-brand-navy mt-1">
                  {settingsMap.vat_registered ? `Registered (${settingsMap.vat_rate}%)` : "Not Registered (0%)"}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-brand-navy/10 p-4">
                <p className="text-[11px] font-bold uppercase text-muted-foreground">
                  VAT Accounting Model
                </p>
                <p className="font-heading text-lg font-extrabold text-brand-navy mt-1 capitalize">
                  {settingsMap.vat_model || "agent"}
                </p>
              </div>
            </div>
          )}
          <PlatformCommissionCard />
        </div>
      )}

      {tab === "health" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { label: "API Service", status: health?.status || "unknown" },
              { label: "PostgreSQL Database", status: health?.components?.database || "unknown" },
              { label: "Redis Cache & Queue", status: health?.components?.cache || "unknown" },
            ].map((item) => {
              const ok = item.status === "ok" || item.status === "healthy";
              return (
                <div
                  key={item.label}
                  className="rounded-2xl bg-white border border-brand-navy/10 p-5 flex items-center justify-between"
                >
                  <div>
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">
                      {item.label}
                    </p>
                    <p className="font-heading text-lg font-extrabold text-brand-navy capitalize mt-0.5">
                      {item.status}
                    </p>
                  </div>
                  {ok ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                  ) : (
                    <XCircle className="w-6 h-6 text-amber-500" />
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl bg-white border border-brand-navy/10 p-5 space-y-2 text-xs">
            <h3 className="font-heading text-sm font-extrabold text-brand-navy">
              UK Compliance &amp; Legal-Gated Features
            </h3>
            <p className="text-muted-foreground">
              &bull; <strong>UK GDPR Data Export &amp; Account Erasure:</strong> Active in Member
              Profile &amp; Account Deletion flows.
            </p>
            <p className="text-muted-foreground">
              &bull; <strong>Presumed Attendance &amp; Known No-Show Reconciliation:</strong> Active
              per Analytics Addendum §§1 &amp; 5.
            </p>
            <p className="text-muted-foreground">
              &bull; <strong>Raw Django Admin:</strong> Isolated at{" "}
              <code className="rounded bg-[#FBF8F3] px-1.5 py-0.5 text-brand-navy">
                /django-admin/
              </code>{" "}
              so Next.js Founder Console owns <code className="rounded bg-[#FBF8F3] px-1.5 py-0.5">/admin/*</code>.
            </p>
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-brand-navy/10 p-3.5">
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder="Search audit log by actor email, action, target, or reason…"
                className="w-full h-9 rounded-xl border border-border pl-9 pr-3 text-xs bg-[#FBF8F3]/50"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-6 h-6 animate-spin text-brand-coral" />
            </div>
          ) : (
            <div className="overflow-x-auto rounded-3xl border border-brand-navy/10 bg-white shadow-2xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="border-b border-brand-stone/30 bg-[#FBF8F3] text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3.5 font-bold text-brand-navy">Timestamp</th>
                    <th className="px-3 py-3.5">Actor</th>
                    <th className="px-3 py-3.5">Action</th>
                    <th className="px-3 py-3.5">Target</th>
                    <th className="px-4 py-3.5">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-stone/20">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        No operator audit entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#FBF8F3]/60">
                        <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                          {new Date(entry.created_at).toLocaleString()}
                        </td>
                        <td className="px-3 py-3 font-semibold text-brand-navy">
                          {entry.actor_email || "System"}
                        </td>
                        <td className="px-3 py-3">
                          <span className="rounded-full bg-brand-navy/10 px-2 py-0.5 text-[10px] font-bold uppercase text-brand-navy">
                            {entry.action_type}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-medium text-brand-navy">{entry.target_label}</span>
                          <span className="text-[10px] text-muted-foreground ml-1">
                            ({entry.target_type})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{entry.reason || "—"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
