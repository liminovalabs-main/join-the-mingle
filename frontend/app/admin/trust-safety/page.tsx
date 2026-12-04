"use client";

import * as React from "react";
import Link from "next/link";
import {
  Flag,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminFeedbackItem,
  AdminGlobalCommsLogItem,
  AdminMingleOperatorItem,
  AdminSafetyReportItem,
  AdminSupportEnquiryItem,
} from "@/types/admin";
import {
  getAdminCommsLogs,
  getAdminFeedback,
  getAdminMingles,
  getAdminSafetyReports,
  getAdminSupportEnquiries,
  sendMingleSMS,
  updateAdminSafetyReport,
  updateAdminSupportEnquiry,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import { Button } from "@/components/ui/button";

export default function AdminTrustSafetyPage() {
  const [tab, setTab] = React.useState<"safety" | "comms" | "feedback">("safety");
  const [reports, setReports] = React.useState<AdminSafetyReportItem[]>([]);
  const [commsLogs, setCommsLogs] = React.useState<AdminGlobalCommsLogItem[]>([]);
  const [feedback, setFeedback] = React.useState<AdminFeedbackItem[]>([]);
  const [support, setSupport] = React.useState<AdminSupportEnquiryItem[]>([]);
  const [mingles, setMingles] = React.useState<AdminMingleOperatorItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [reportNotes, setReportNotes] = React.useState<Record<string, string>>({});

  // SMS Composer
  const [smsMingleId, setSmsMingleId] = React.useState("");
  const [smsScope, setSmsScope] = React.useState<"confirmed" | "confirmed_and_held">("confirmed");
  const [smsMessage, setSmsMessage] = React.useState("");
  const [sendingSms, setSendingSms] = React.useState(false);

  // Comms filter
  const [channelFilter, setChannelFilter] = React.useState("");

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [repRes, commsRes, fbRes, supRes, mRes] = await Promise.all([
        getAdminSafetyReports().catch(() => ({ success: false, results: [] })),
        getAdminCommsLogs(channelFilter ? { channel: channelFilter } : undefined).catch(() => ({
          success: false,
          results: [],
        })),
        getAdminFeedback().catch(() => ({ success: false, results: [] })),
        getAdminSupportEnquiries().catch(() => ({ success: false, results: [] })),
        getAdminMingles().catch(() => ({ success: false, results: [] })),
      ]);
      setReports(repRes.results || []);
      setCommsLogs(commsRes.results || []);
      setFeedback(fbRes.results || []);
      setSupport(supRes.results || []);
      setMingles(mRes.results || []);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [channelFilter]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUpdateSafetyStatus = async (id: string, status: string, notes?: string) => {
    setBusyId(id);
    try {
      await updateAdminSafetyReport(id, {
        status,
        ...(notes !== undefined ? { admin_notes: notes } : {}),
      });
      toast.success(`Safety report updated (${status})`);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateSupportStatus = async (id: string, status: string) => {
    setBusyId(id);
    try {
      await updateAdminSupportEnquiry(id, { status });
      toast.success(`Support enquiry marked ${status}`);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsMingleId || !smsMessage.trim()) {
      toast.error("Select a mingle and enter an SMS message.");
      return;
    }
    setSendingSms(true);
    try {
      const res = await sendMingleSMS(smsMingleId, smsScope, smsMessage.trim());
      toast.success(`Dispatched targeted SMS to ${res.recipient_count} recipient(s)`);
      setSmsMessage("");
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSendingSms(false);
    }
  };

  const openSafetyCount = reports.filter((r) => r.status !== "resolved").length;

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral">
            <ShieldAlert className="w-3.5 h-3.5" />
            Operator Management
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            Safety, SMS &amp; Feedback
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Resolve confidential safety reports, send targeted mingle SMS updates, inspect global
            email/SMS delivery logs, and review post-mingle ratings &amp; support enquiries.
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
          onClick={() => setTab("safety")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "safety"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <Flag className="w-3.5 h-3.5" />
          Confidential Safety Reports
          {openSafetyCount > 0 && (
            <span className="rounded-full bg-brand-coral text-white px-2 py-0.5 text-[10px] font-extrabold">
              {openSafetyCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab("comms")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "comms"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          Targeted SMS &amp; Comms Logs ({commsLogs.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("feedback")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "feedback"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          Feedback ({feedback.length}) &amp; Support ({support.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      ) : tab === "safety" ? (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="rounded-3xl bg-white p-12 border border-brand-navy/10 text-center text-xs text-muted-foreground">
              No confidential safety reports on file.
            </div>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl bg-white border border-brand-navy/10 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 text-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-heading text-sm font-extrabold text-brand-navy">
                      Reported: {r.reported_name} ({r.reported_email})
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        r.status === "resolved"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    Reporter: {r.reporter_name} &bull; Reason: <strong>{r.reason}</strong>
                    {r.mingle_title ? ` · Mingle: ${r.mingle_title}` : ""}
                  </p>
                  {r.details && <p className="text-brand-navy/90 pt-1">{r.details}</p>}
                  <div className="pt-2 flex flex-col sm:flex-row gap-2 max-w-xl">
                    <input
                      value={reportNotes[r.id] ?? r.admin_notes ?? ""}
                      onChange={(e) =>
                        setReportNotes((prev) => ({ ...prev, [r.id]: e.target.value }))
                      }
                      placeholder="Add confidential investigation notes…"
                      className="flex-1 h-8 rounded-lg border border-border px-2.5 text-xs bg-[#FBF8F3]/60"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === r.id}
                      onClick={() =>
                        handleUpdateSafetyStatus(
                          r.id,
                          r.status,
                          reportNotes[r.id] ?? r.admin_notes ?? ""
                        )
                      }
                      className="h-8 rounded-lg text-[11px] font-bold shrink-0"
                    >
                      Save Note
                    </Button>
                  </div>
                  <div className="pt-1">
                    <Link
                      href="/admin/members"
                      className="text-[11px] font-bold text-brand-coral hover:underline"
                    >
                      Open Member Moderation →
                    </Link>
                  </div>
                </div>

                <select
                  aria-label={`Safety report status for ${r.reported_name}`}
                  disabled={busyId === r.id}
                  value={r.status}
                  onChange={(e) => handleUpdateSafetyStatus(r.id, e.target.value)}
                  className="h-9 rounded-xl border border-border px-3 text-xs font-bold bg-[#FBF8F3] shrink-0"
                >
                  <option value="open">Open</option>
                  <option value="under_review">Under Review</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
            ))
          )}
        </div>
      ) : tab === "comms" ? (
        <div className="space-y-5">
          {/* Targeted Mingle SMS Composer */}
          <form
            onSubmit={handleSendSms}
            className="rounded-2xl bg-white border border-brand-navy/10 p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy">
              Send Targeted Operational SMS to Mingle Participants
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={smsMingleId}
                onChange={(e) => setSmsMingleId(e.target.value)}
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/50"
              >
                <option value="">Select Mingle…</option>
                {mingles.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.event_date})
                  </option>
                ))}
              </select>
              <select
                value={smsScope}
                onChange={(e) =>
                  setSmsScope(e.target.value as "confirmed" | "confirmed_and_held")
                }
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/50 font-semibold"
              >
                <option value="confirmed">Confirmed Attendees Only</option>
                <option value="confirmed_and_held">Confirmed + Active 24h Holds</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={smsMessage}
              onChange={(e) => setSmsMessage(e.target.value)}
              placeholder="Operational update (e.g. venue entrance change, weather note)…"
              className="w-full rounded-xl border border-border p-3 text-xs bg-[#FBF8F3]/50"
            />
            <Button
              type="submit"
              disabled={sendingSms}
              size="sm"
              className="rounded-xl bg-brand-coral hover:bg-brand-coral/90 text-white text-xs font-bold"
            >
              <Send className="w-3.5 h-3.5 mr-1.5" />
              {sendingSms ? "Sending SMS…" : "Dispatch SMS Broadcast"}
            </Button>
          </form>

          {/* Global Comms Log */}
          <div className="rounded-3xl bg-white border border-brand-navy/10 overflow-hidden">
            <div className="p-4 border-b border-brand-navy/10 bg-[#FBF8F3] flex items-center justify-between">
              <span className="text-xs font-bold text-brand-navy">
                Global Email &amp; SMS Delivery Ledger
              </span>
              <select
                aria-label="Filter comms by channel"
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="h-8 rounded-lg border border-border px-2.5 text-xs bg-white font-semibold"
              >
                <option value="">All Channels</option>
                <option value="email">Email</option>
                <option value="sms">SMS</option>
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="border-b border-brand-stone/30 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Channel &amp; Type</th>
                    <th className="px-3 py-3">Recipient</th>
                    <th className="px-3 py-3">Mingle</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-stone/20">
                  {commsLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        No delivery logs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    commsLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[#FBF8F3]/60">
                        <td className="px-4 py-3">
                          <span className="uppercase font-bold text-brand-navy">{log.channel}</span>{" "}
                          <span className="text-muted-foreground">({log.comm_type})</span>
                        </td>
                        <td className="px-3 py-3">{log.recipient_email || log.recipient_name || "—"}</td>
                        <td className="px-3 py-3">{log.mingle_title || "—"}</td>
                        <td className="px-3 py-3">
                          <span className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[10px] font-bold uppercase">
                            {log.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-muted-foreground">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Post-Mingle Feedback */}
          <div className="rounded-3xl bg-white border border-brand-navy/10 p-5 space-y-3">
            <h3 className="font-heading text-sm font-extrabold text-brand-navy">
              Post-Mingle Member Reviews ({feedback.length})
            </h3>
            {feedback.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No post-mingle reviews submitted yet.
              </p>
            ) : (
              <div className="divide-y divide-brand-stone/20">
                {feedback.map((f) => (
                  <div key={f.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-brand-navy">{f.mingle_title}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                        {f.overall_rating}/5
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      By {f.author_name} &bull; {f.venue_name}
                    </p>
                    {f.comment && <p className="text-brand-navy/90">{f.comment}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Support Enquiries */}
          <div className="rounded-3xl bg-white border border-brand-navy/10 p-5 space-y-3">
            <h3 className="font-heading text-sm font-extrabold text-brand-navy">
              Support Enquiries Inbox ({support.length})
            </h3>
            {support.length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">
                No support enquiries submitted yet.
              </p>
            ) : (
              <div className="divide-y divide-brand-stone/20">
                {support.map((s) => (
                  <div
                    key={s.id}
                    className="py-3 text-xs flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="font-bold text-brand-navy">{s.subject}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {s.name} ({s.email})
                      </p>
                      <p className="text-brand-navy/85">{s.message}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === s.id}
                      onClick={() =>
                        handleUpdateSupportStatus(
                          s.id,
                          s.status === "resolved" ? "open" : "resolved"
                        )
                      }
                      className="h-7 rounded-lg text-[11px] font-bold shrink-0"
                    >
                      {s.status === "resolved" ? "Reopen" : "Resolve"}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
