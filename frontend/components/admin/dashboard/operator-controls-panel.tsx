"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Ban,
  CheckCircle2,
  Gift,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import {
  AdminMingleOperatorItem,
  AdminSMSBroadcastItem,
  AdminUserSummary,
  IdentityReviewItem,
  NotificationDeliveryLogItem,
} from "@/types/admin";
import { ReferralReward } from "@/types/referral";
import {
  cancelAdminMingle,
  getAdminReferrals,
  getMingleSMSHistory,
  moderateAdminUser,
  resolveIdentityReview,
  sendMingleSMS,
  updateAdminMingle,
} from "@/lib/api/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface OperatorControlsPanelProps {
  mingles: AdminMingleOperatorItem[];
  users: AdminUserSummary[];
  identityReviews: IdentityReviewItem[];
  onRefresh: () => void;
}

export function OperatorControlsPanel({
  mingles,
  users,
  identityReviews,
  onRefresh,
}: OperatorControlsPanelProps) {
  const [selectedMingleId, setSelectedMingleId] = React.useState(mingles[0]?.id || "");
  const [smsTarget, setSmsTarget] = React.useState<"confirmed" | "confirmed_and_held">("confirmed");
  const [smsMessage, setSmsMessage] = React.useState("");
  const [sendingSms, setSendingSms] = React.useState(false);
  const [broadcasts, setBroadcasts] = React.useState<AdminSMSBroadcastItem[]>([]);
  const [deliveryLogs, setDeliveryLogs] = React.useState<NotificationDeliveryLogItem[]>([]);
  const [referralRewards, setReferralRewards] = React.useState<ReferralReward[]>([]);
  const [userSearch, setUserSearch] = React.useState("");

  const activeSmsMingleId = selectedMingleId || mingles[0]?.id || "";

  React.useEffect(() => {
    if (!activeSmsMingleId || typeof getMingleSMSHistory !== "function") return;
    getMingleSMSHistory(activeSmsMingleId)
      .then((res) => {
        setBroadcasts(res.broadcasts || []);
        setDeliveryLogs(res.delivery_logs || []);
      })
      .catch(() => {
        setBroadcasts([]);
        setDeliveryLogs([]);
      });
  }, [activeSmsMingleId]);

  React.useEffect(() => {
    if (typeof getAdminReferrals !== "function") return;
    getAdminReferrals()
      .then((res) => {
        setReferralRewards(res.rewards || []);
      })
      .catch(() => {});
  }, []);

  const handleToggleMingleField = async (
    m: AdminMingleOperatorItem,
    field: "is_curated" | "booking_fee_enabled" | "referral_earn_enabled" | "referral_redeem_enabled"
  ) => {
    try {
      await updateAdminMingle(m.id, { [field]: !m[field] });
      toast.success(`Updated ${m.title}.`);
      onRefresh();
    } catch {
      toast.error("Could not update mingle operator setting.");
    }
  };

  const handleCancelMingle = async (m: AdminMingleOperatorItem) => {
    try {
      await cancelAdminMingle(m.id);
      toast.success(`Cancelled ${m.title} and initiated full attendee refunds/voids.`);
      onRefresh();
    } catch {
      toast.error("Could not cancel mingle.");
    }
  };

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSmsMingleId || !smsMessage.trim()) return;
    setSendingSms(true);
    try {
      const res = await sendMingleSMS(activeSmsMingleId, smsTarget, smsMessage);
      toast.success(`Targeted SMS queued to ${res.recipient_count} attendee(s).`);
      setSmsMessage("");
      const history = await getMingleSMSHistory(activeSmsMingleId).catch(() => null);
      if (history) {
        setBroadcasts(history.broadcasts || []);
        setDeliveryLogs(history.delivery_logs || []);
      }
      onRefresh();
    } catch {
      toast.error("Failed to send targeted SMS.");
    } finally {
      setSendingSms(false);
    }
  };

  const handleModerate = async (
    userId: string,
    action: "suspend" | "block" | "remove" | "reactivate"
  ) => {
    try {
      await moderateAdminUser(userId, action, `Founder operator action: ${action}`);
      toast.success(`Member account updated (${action}).`);
      onRefresh();
    } catch {
      toast.error("Could not update member moderation status.");
    }
  };

  const handleResolveIdentity = async (
    profileId: string,
    decision: "approve" | "reject" | "clear_name_flag"
  ) => {
    try {
      await resolveIdentityReview(profileId, decision);
      toast.success(`Identity review resolved (${decision}).`);
      onRefresh();
    } catch {
      toast.error("Could not resolve identity review.");
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) || (u.display_name || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8 text-left">
      {/* 1. Operator Event Toggles (Curates, Booking Fee, Referral Eligibility & Cancel) */}
      <section className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-brand-coral" />
            <div>
              <h3 className="font-heading text-base font-extrabold text-brand-navy">
                Operator Mingle Controls (mingler Curates, Fees &amp; Referrals)
              </h3>
              <p className="text-xs text-muted-foreground">
                Configure per-event fee waivers, referral earning/redemption eligibility, and manual
                founder cancellation.
              </p>
            </div>
          </div>
          <Badge className="bg-[#FBF8F3] text-brand-navy border-border/70 text-xs">
            {mingles.length} events
          </Badge>
        </div>

        {mingles.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4">No mingles found.</p>
        ) : (
          <div className="space-y-2.5">
            {mingles.slice(0, 12).map((m) => (
              <div
                key={m.id}
                className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl border border-border/70 bg-[#FBF8F3]/50 p-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-sm text-brand-navy">{m.title}</p>
                    <span className="rounded-full bg-white border border-border px-2 py-0.5 text-[10px] font-bold uppercase text-brand-navy/70">
                      {m.status}
                    </span>
                    {m.is_curated && (
                      <span className="rounded-full bg-brand-coral text-white px-2 py-0.5 text-[10px] font-bold">
                        mingler Curates
                      </span>
                    )}
                  </div>
                  <p className="text-muted-foreground">
                    {m.venue_name} &bull; {m.event_date} &bull; £{m.ticket_price} &bull; Min
                    attendance: {m.min_attendance || 4} / {m.capacity}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={m.is_curated ? "coral" : "outline"}
                    onClick={() => handleToggleMingleField(m, "is_curated")}
                    className="h-8 rounded-full text-[11px] font-bold"
                  >
                    {m.is_curated ? "Curated: ON" : "Curated: OFF"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleToggleMingleField(m, "booking_fee_enabled")}
                    className="h-8 rounded-full text-[11px] font-semibold"
                  >
                    Fee: {m.booking_fee_enabled ? "£2/place" : "Waived (£0)"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleToggleMingleField(m, "referral_redeem_enabled")}
                    className="h-8 rounded-full text-[11px] font-semibold"
                  >
                    Referrals: {m.referral_redeem_enabled ? "Eligible" : "Excluded"}
                  </Button>
                  {m.status === "published" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleCancelMingle(m)}
                      className="h-8 rounded-full text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1" /> Cancel &amp; Refund
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Targeted Mingle SMS Broadcast + Delivery Audit Table */}
      <section className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-5">
        <div className="flex items-center gap-2.5">
          <MessageSquare className="w-5 h-5 text-brand-coral" />
          <div>
            <h3 className="font-heading text-base font-extrabold text-brand-navy">
              Targeted Mingle SMS Broadcast
            </h3>
            <p className="text-xs text-muted-foreground">
              Send urgent day-of venue or arrival updates via Twilio SMS with live delivery status
              logs.
            </p>
          </div>
        </div>

        <form onSubmit={handleSendSms} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              aria-label="Select mingle for SMS"
              value={activeSmsMingleId}
              onChange={(e) => setSelectedMingleId(e.target.value)}
              className="h-10 rounded-xl border border-input bg-[#FBF8F3]/60 px-3 text-xs font-semibold text-brand-navy"
            >
              {mingles.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title} ({m.event_date})
                </option>
              ))}
            </select>
            <select
              aria-label="Select SMS audience"
              value={smsTarget}
              onChange={(e) => setSmsTarget(e.target.value as "confirmed" | "confirmed_and_held")}
              className="h-10 rounded-xl border border-input bg-[#FBF8F3]/60 px-3 text-xs font-semibold text-brand-navy"
            >
              <option value="confirmed">Confirmed attendees only</option>
              <option value="confirmed_and_held">Confirmed &amp; 24h held seats</option>
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Input
              placeholder="Urgent arrival or venue update SMS (e.g. Meet upstairs in the Garden Room)…"
              value={smsMessage}
              onChange={(e) => setSmsMessage(e.target.value)}
              className="flex-1"
            />
            <Button
              type="submit"
              variant="coral"
              size="sm"
              isLoading={sendingSms}
              disabled={!smsMessage.trim() || !activeSmsMingleId}
              className="h-10 rounded-xl px-5 text-xs font-bold uppercase tracking-wider shrink-0"
            >
              Send Targeted SMS
            </Button>
          </div>
        </form>

        {(broadcasts.length > 0 || deliveryLogs.length > 0) && (
          <div className="overflow-x-auto rounded-2xl border border-border/60">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FBF8F3] text-[11px] uppercase tracking-wider text-muted-foreground border-b border-border/60">
                <tr>
                  <th className="px-4 py-2.5">Recipient / Broadcast</th>
                  <th className="px-4 py-2.5">Channel</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {deliveryLogs.slice(0, 8).map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-medium text-brand-navy">
                      {log.recipient_name || "Attendee"}
                    </td>
                    <td className="px-4 py-2.5 uppercase">{log.channel}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          log.status === "sent" || log.status === "delivered"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {new Date(log.created_at).toLocaleString("en-GB")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3. Identity Reviews & Referral Rewards Queue (2-Col Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-amber-600" />
            <div>
              <h3 className="font-heading text-base font-extrabold text-brand-navy">
                Identity Reviews ({identityReviews.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                2nd DOB mismatches &amp; legal-name discrepancy flags
              </p>
            </div>
          </div>

          {identityReviews.length === 0 ? (
            <div className="rounded-2xl bg-[#FBF8F3] p-5 text-xs text-muted-foreground flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>All Stripe Identity checks are clear.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {identityReviews.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 p-3.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-brand-navy">
                      {item.display_name} ({item.email})
                    </p>
                    <p className="text-muted-foreground mt-0.5">
                      Status: {item.identity_status} &bull; DOB mismatches: {item.dob_mismatch_count}
                      {item.name_discrepancy_flagged ? ` · ${item.name_discrepancy_note}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="coral"
                      onClick={() => handleResolveIdentity(item.id, "approve")}
                      className="rounded-full h-8 text-xs"
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleResolveIdentity(item.id, "reject")}
                      className="rounded-full h-8 text-xs"
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
          <div className="flex items-center gap-2.5">
            <Gift className="w-5 h-5 text-brand-coral" />
            <div>
              <h3 className="font-heading text-base font-extrabold text-brand-navy">
                Outstanding Referral Rewards ({referralRewards.length})
              </h3>
              <p className="text-xs text-muted-foreground">
                Active 10% / 15% rewards &amp; upcoming 90-day expiries
              </p>
            </div>
          </div>

          {referralRewards.length === 0 ? (
            <div className="rounded-2xl bg-[#FBF8F3] p-5 text-xs text-muted-foreground">
              No referral rewards minted yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {referralRewards.slice(0, 8).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-[#FBF8F3]/50 p-3 text-xs tabular-nums"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-brand-navy truncate">
                      {r.discount_percent}% off &bull; {r.source_mingle_title || "Completed mingle"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Expires {new Date(r.expires_at).toLocaleDateString("en-GB")}
                    </p>
                  </div>
                  <span className="rounded-full bg-white border border-border px-2.5 py-0.5 text-[10px] font-bold uppercase text-brand-navy">
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 4. Member Moderation */}
      <section className="rounded-3xl border border-brand-navy/10 bg-white p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-brand-navy" />
            <div>
              <h3 className="font-heading text-base font-extrabold text-brand-navy">
                Member Moderation
              </h3>
              <p className="text-xs text-muted-foreground">
                Suspend, block, or reactivate accounts (enforced immediately across active JWTs).
              </p>
            </div>
          </div>
          <Input
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Filter members by name or email…"
            className="sm:max-w-xs h-9 text-xs bg-[#FBF8F3]/60"
          />
        </div>

        <div className="space-y-2">
          {filteredUsers.slice(0, 15).map((u) => (
            <div
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 p-3.5 text-xs"
            >
              <div>
                <p className="font-bold text-brand-navy">{u.display_name || u.email}</p>
                <p className="text-muted-foreground">
                  {u.email} &bull; Status:{" "}
                  <strong className="uppercase text-brand-navy">{u.account_status}</strong> &bull;
                  KYC: {u.identity_status || "unverified"}
                </p>
              </div>
              <div className="flex gap-2">
                {u.account_status === "active" ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleModerate(u.id, "suspend")}
                      className="rounded-full h-8 text-xs"
                    >
                      Suspend
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleModerate(u.id, "block")}
                      className="rounded-full h-8 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                    >
                      <Ban className="w-3 h-3 mr-1" /> Block
                    </Button>
                  </>
                ) : u.account_status !== "removed" ? (
                  <Button
                    size="sm"
                    variant="coral"
                    onClick={() => handleModerate(u.id, "reactivate")}
                    className="rounded-full h-8 text-xs"
                  >
                    Reactivate
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
