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
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AdminAuditLogItem, PlatformSettingsMap } from "@/types/admin";
import {
  getAdminAuditLogs,
  getCommissionSettings,
  getSystemHealth,
  updatePlatformSetting,
} from "@/lib/api/admin";
import { invalidatePlatformConfigCache } from "@/hooks/use-platform-config";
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

  const [feeInput, setFeeInput] = React.useState("2.00");
  const [vatRegistered, setVatRegistered] = React.useState(false);
  const [vatRateInput, setVatRateInput] = React.useState("20.00");
  const [requireIdGate, setRequireIdGate] = React.useState(false);
  const [requireSmsGate, setRequireSmsGate] = React.useState(true);
  const [idUnitFeeInput, setIdUnitFeeInput] = React.useState("1.50");
  const [savingCommercial, setSavingCommercial] = React.useState(false);
  const [savingGateKey, setSavingGateKey] = React.useState<string | null>(null);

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
      if (commRes?.settings) {
        setSettingsMap(commRes.settings);
        setFeeInput(String(commRes.settings.booking_fee ?? "2.00"));
        setVatRegistered(Boolean(commRes.settings.vat_registered));
        setVatRateInput(String(commRes.settings.vat_rate ?? "20.00"));
        setRequireIdGate(Boolean(commRes.settings.require_identity_verification));
        setRequireSmsGate(
          commRes.settings.require_sms_verification === undefined
            ? true
            : Boolean(commRes.settings.require_sms_verification)
        );
        setIdUnitFeeInput(String(commRes.settings.stripe_identity_unit_fee ?? "1.50"));
      }
      setHealth(healthRes);
      setAuditLogs(auditRes.results || []);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [auditQuery]);

  const handleSaveFeeAndVat = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCommercial(true);
    try {
      await Promise.all([
        updatePlatformSetting("booking_fee", Number(feeInput).toFixed(2), "Updated via Admin Settings"),
        updatePlatformSetting("vat_registered", vatRegistered, "Updated via Admin Settings"),
        updatePlatformSetting("vat_rate", Number(vatRateInput).toFixed(2), "Updated via Admin Settings"),
        updatePlatformSetting(
          "stripe_identity_unit_fee",
          Number(idUnitFeeInput).toFixed(2),
          "Updated Stripe Identity unit fee via Admin Settings"
        ),
      ]);
      invalidatePlatformConfigCache();
      toast.success("Commercial & UK VAT settings updated");
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingCommercial(false);
    }
  };

  const handleToggleGate = async (
    key: "require_identity_verification" | "require_sms_verification",
    nextVal: boolean,
    label: string
  ) => {
    setSavingGateKey(key);
    try {
      await updatePlatformSetting(
        key,
        nextVal,
        `${label} switched ${nextVal ? "ON" : "OFF"} via Admin Settings`
      );
      invalidatePlatformConfigCache();
      if (key === "require_identity_verification") setRequireIdGate(nextVal);
      else setRequireSmsGate(nextVal);
      toast.success(`${label} switched ${nextVal ? "ON" : "OFF"}`);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingGateKey(null);
    }
  };

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy">
          Settings &amp; Audit Log
        </h1>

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

          {/* Verification & Launch Gate Controls (1-Click Stripe Identity & SMS Toggles) */}
          <div className="rounded-3xl bg-white border border-brand-navy/10 p-6 shadow-2xs space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-brand-navy text-brand-ivory flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-brand-coral" />
              </div>
              <div>
                <h3 className="font-heading text-lg font-extrabold text-brand-navy">
                  Verification &amp; Launch Gates
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Switch member verification gates on or off live without a code deploy. Changes take effect immediately and are recorded in the Audit Log.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Stripe Identity Toggle */}
              <div className="rounded-2xl border border-brand-navy/10 bg-[#FBF8F3]/60 p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-brand-navy">Stripe Identity Verification</p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        requireIdGate
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-stone-200 text-stone-700"
                      }`}
                    >
                      {requireIdGate ? "ON" : "OFF"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {requireIdGate
                      ? "Members must complete one-time Stripe ID check before their first checkout."
                      : "Switched off for launch so members can book immediately. Turn on at any time."}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={savingGateKey === "require_identity_verification"}
                  onClick={() =>
                    handleToggleGate(
                      "require_identity_verification",
                      !requireIdGate,
                      "Stripe Identity Verification"
                    )
                  }
                  className={`rounded-xl text-xs font-bold shrink-0 px-4 h-9 ${
                    requireIdGate
                      ? "bg-brand-navy hover:bg-brand-navy/90 text-white"
                      : "bg-brand-coral hover:bg-brand-coral/90 text-white"
                  }`}
                >
                  {savingGateKey === "require_identity_verification"
                    ? "Saving…"
                    : requireIdGate
                    ? "Turn OFF"
                    : "Turn ON"}
                </Button>
              </div>

              {/* SMS Verification Toggle */}
              <div className="rounded-2xl border border-brand-navy/10 bg-[#FBF8F3]/60 p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-brand-navy">First-Booking SMS OTP</p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        requireSmsGate
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-stone-200 text-stone-700"
                      }`}
                    >
                      {requireSmsGate ? "ON" : "OFF"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {requireSmsGate
                      ? "Members verify their mobile number once via 6-digit SMS at first checkout."
                      : "Switched off while Twilio SMS is being configured."}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={savingGateKey === "require_sms_verification"}
                  onClick={() =>
                    handleToggleGate(
                      "require_sms_verification",
                      !requireSmsGate,
                      "First-Booking SMS OTP"
                    )
                  }
                  className={`rounded-xl text-xs font-bold shrink-0 px-4 h-9 ${
                    requireSmsGate
                      ? "bg-brand-navy hover:bg-brand-navy/90 text-white"
                      : "bg-brand-coral hover:bg-brand-coral/90 text-white"
                  }`}
                >
                  {savingGateKey === "require_sms_verification"
                    ? "Saving…"
                    : requireSmsGate
                    ? "Turn OFF"
                    : "Turn ON"}
                </Button>
              </div>
            </div>
          </div>

          {/* Editable Booking Fee & UK VAT Controls */}
          <form
            onSubmit={handleSaveFeeAndVat}
            className="rounded-3xl bg-white border border-brand-navy/10 p-6 shadow-2xs space-y-4"
          >
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-coral">
                Guest Fee, Stripe Identity Cost &amp; UK Tax Controls
              </p>
              <h3 className="font-heading text-lg font-extrabold text-brand-navy mt-0.5">
                Booking Fee &amp; UK VAT Settings
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">
                  Guest Booking Fee (£)
                </span>
                <input
                  type="number"
                  step="0.50"
                  min={0}
                  max={25}
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">
                  Stripe Identity Unit Fee (£)
                </span>
                <input
                  type="number"
                  step="0.05"
                  min={0}
                  max={10}
                  value={idUnitFeeInput}
                  onChange={(e) => setIdUnitFeeInput(e.target.value)}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-bold text-brand-navy">UK VAT Rate (%)</span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={30}
                  value={vatRateInput}
                  onChange={(e) => setVatRateInput(e.target.value)}
                  className="w-full h-10 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/40"
                />
              </label>

              <label className="flex items-center gap-2.5 h-10 rounded-xl border border-brand-navy/15 px-3 cursor-pointer hover:bg-[#FBF8F3]">
                <input
                  type="checkbox"
                  checked={vatRegistered}
                  onChange={(e) => setVatRegistered(e.target.checked)}
                  className="rounded accent-brand-coral"
                />
                <span className="text-xs font-bold text-brand-navy">UK VAT Registered</span>
              </label>
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={savingCommercial}
                className="rounded-xl bg-brand-coral hover:bg-brand-coral/90 text-white text-xs font-bold px-5 h-10"
              >
                {savingCommercial ? "Saving…" : "Save Commercial & VAT Settings"}
              </Button>
            </div>
          </form>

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
