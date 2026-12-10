"use client";

import * as React from "react";
import {
  CheckCircle2,
  Gift,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminMingleOperatorItem,
  AdminUserSummary,
  AnalyticsReferralSummary,
  IdentityReviewItem,
} from "@/types/admin";
import { ReferralReward } from "@/types/referral";
import {
  getAdminMingles,
  getAdminReferrals,
  getAdminUsers,
  getIdentityReviews,
  grantManualReferralReward,
  moderateAdminUser,
  resolveIdentityReview,
  revokeReferralReward,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { SuspendMemberModal } from "@/components/admin/operator/suspend-member-modal";

export default function AdminMembersPage() {
  const [tab, setTab] = React.useState<"directory" | "kyc" | "referrals">("directory");
  const [users, setUsers] = React.useState<AdminUserSummary[]>([]);
  const [reviews, setReviews] = React.useState<IdentityReviewItem[]>([]);
  const [referralSummary, setReferralSummary] = React.useState<AnalyticsReferralSummary | null>(
    null
  );
  const [rewards, setRewards] = React.useState<ReferralReward[]>([]);
  const [mingles, setMingles] = React.useState<AdminMingleOperatorItem[]>([]);
  const [search, setSearch] = React.useState("");
  const [suspendTarget, setSuspendTarget] = React.useState<AdminUserSummary | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // Manual referral grant form
  const [grantProfileId, setGrantProfileId] = React.useState("");
  const [grantMingleId, setGrantMingleId] = React.useState("");
  const [grantPercent, setGrantPercent] = React.useState<10 | 15>(10);
  const [grantReason, setGrantReason] = React.useState("");
  const [granting, setGranting] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, rRes, refRes, mRes] = await Promise.all([
        getAdminUsers(),
        getIdentityReviews().catch(() => ({ success: false, results: [] })),
        getAdminReferrals().catch(() => null),
        getAdminMingles().catch(() => ({ success: false, results: [] })),
      ]);
      setUsers(uRes.results || []);
      setReviews(rRes.results || []);
      if (refRes) {
        setReferralSummary(refRes.summary);
        setRewards(refRes.rewards || []);
      }
      setMingles(mRes.results || []);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConfirmSuspend = async (payload: {
    duration_days?: number;
    permanent: boolean;
    reason: string;
  }) => {
    if (!suspendTarget) return;
    setBusyId(suspendTarget.id);
    try {
      await moderateAdminUser(suspendTarget.id, "suspend", payload.reason, {
        duration_days: payload.duration_days,
        permanent: payload.permanent,
      });
      const label = payload.permanent
        ? "permanently suspended"
        : `suspended for ${payload.duration_days} ${payload.duration_days === 1 ? "day" : "days"}`;
      toast.success(
        `${suspendTarget.display_name || suspendTarget.email} ${label} — notification email sent`
      );
      setSuspendTarget(null);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleReactivate = async (u: AdminUserSummary) => {
    setBusyId(u.id);
    try {
      await moderateAdminUser(u.id, "reactivate", "Reactivated by admin");
      toast.success(`Reactivated ${u.display_name || u.email} — notification email sent`);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveIdentity = async (
    item: IdentityReviewItem,
    decision: "approve" | "reject" | "clear_name_flag"
  ) => {
    setBusyId(item.id);
    try {
      await resolveIdentityReview(item.id, decision);
      toast.success(`Identity review resolved (${decision}) for ${item.display_name}`);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleGrantReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantProfileId || !grantMingleId || !grantReason.trim()) {
      toast.error("Select a member, qualifying mingle, and enter an audit reason.");
      return;
    }
    setGranting(true);
    try {
      await grantManualReferralReward({
        profile_id: grantProfileId,
        mingle_id: grantMingleId,
        discount_percent: grantPercent,
        reason: grantReason.trim(),
      });
      toast.success(`Granted ${grantPercent}% referral voucher`);
      setGrantReason("");
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setGranting(false);
    }
  };

  const handleRevokeReward = async (id: string) => {
    setBusyId(id);
    try {
      await revokeReferralReward(id, "Revoked by founder admin");
      toast.success("Referral voucher revoked");
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      u.email.toLowerCase().includes(q) ||
      (u.display_name || "").toLowerCase().includes(q) ||
      (u.referral_code || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-coral">
            <Users className="w-3.5 h-3.5" />
            Operator Management
          </div>
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy mt-0.5">
            Members, KYC &amp; Referrals
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Moderate member accounts, resolve identity &amp; name-discrepancy reviews, and manage
            referral vouchers.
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
          onClick={() => setTab("directory")}
          className={`relative px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "directory"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          Member Directory ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("kyc")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "kyc"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Identity &amp; Name Reviews
          {reviews.length > 0 && (
            <span className="rounded-full bg-brand-coral text-white px-2 py-0.5 text-[10px] font-extrabold">
              {reviews.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab("referrals")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "referrals"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <Gift className="w-3.5 h-3.5" />
          Referral Vouchers ({rewards.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      ) : tab === "directory" ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white border border-brand-navy/10 p-4">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search member name, email, or referral code…"
                className="w-full h-9 rounded-xl border border-border pl-9 pr-3 text-xs bg-[#FBF8F3]/50"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-3xl border border-brand-navy/10 bg-white shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="border-b border-brand-stone/30 bg-[#FBF8F3] text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3.5 font-bold text-brand-navy">Member</th>
                  <th className="px-3 py-3.5">KYC / Mobile</th>
                  <th className="px-3 py-3.5">Referral Code</th>
                  <th className="px-3 py-3.5 text-right">Bookings</th>
                  <th className="px-3 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-stone/20 tabular-nums">
                {filteredUsers.map((u) => {
                  const isPermanent =
                    u.is_permanent_suspension ||
                    u.account_status === "blocked" ||
                    (u.account_status === "suspended" && !u.suspended_until);
                  const untilDate = u.suspended_until ? new Date(u.suspended_until) : null;
                  const daysLeft = untilDate
                    ? Math.max(1, Math.ceil((untilDate.getTime() - Date.now()) / 86400000))
                    : null;

                  return (
                    <tr key={u.id} className="hover:bg-[#FBF8F3]/60 transition-colors">
                      <th scope="row" className="px-4 py-3.5 font-semibold text-brand-navy">
                        <div>{u.display_name || "No Display Name"}</div>
                        <div className="text-[11px] font-normal text-muted-foreground">{u.email}</div>
                      </th>
                      <td className="px-3 py-3.5">
                        <span className="capitalize font-medium">{u.identity_status}</span>
                        {u.mobile_verified && (
                          <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                            SMS✓
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 font-mono text-[11px] text-brand-navy">
                        {u.referral_code || "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right font-semibold">
                        {u.bookings_count ?? 0}
                      </td>
                      <td className="px-3 py-3.5">
                        {u.account_status === "active" ? (
                          <span className="inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700">
                            Active
                          </span>
                        ) : u.account_status === "removed" ? (
                          <span className="inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase bg-gray-100 text-gray-600">
                            Removed
                          </span>
                        ) : isPermanent ? (
                          <span className="inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase bg-rose-100 text-rose-700">
                            Suspended · Permanent
                          </span>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                              Suspended · {daysLeft}d left
                            </span>
                            {untilDate && (
                              <div className="text-[10px] text-muted-foreground">
                                Until{" "}
                                {untilDate.toLocaleDateString("en-GB", {
                                  day: "numeric",
                                  month: "short",
                                  year: "numeric",
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {u.account_status === "active" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === u.id}
                              onClick={() => setSuspendTarget(u)}
                              className="h-7 rounded-lg text-[11px] font-bold border-brand-coral/40 text-brand-coral hover:bg-brand-coral hover:text-white transition-colors"
                            >
                              Suspend
                            </Button>
                          ) : u.account_status !== "removed" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === u.id}
                              onClick={() => handleReactivate(u)}
                              className="h-7 rounded-lg text-[11px] font-bold border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                            >
                              <UserCheck className="w-3 h-3 mr-1" />
                              Reactivate
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === "kyc" ? (
        <div className="space-y-3">
          {reviews.length === 0 ? (
            <div className="rounded-3xl bg-white p-12 border border-brand-navy/10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
              <p className="text-sm font-bold text-brand-navy">Identity Review Queue Clear</p>
              <p className="text-xs text-muted-foreground">
                No DOB mismatches or legal name discrepancies awaiting review.
              </p>
            </div>
          ) : (
            reviews.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-white border border-brand-navy/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <p className="font-heading text-sm font-extrabold text-brand-navy">
                    {item.display_name} ({item.legal_first_name} {item.legal_last_name})
                  </p>
                  <p className="text-muted-foreground">
                    {item.email} &bull; DOB: {item.date_of_birth || "Missing"} &bull; Mismatches:{" "}
                    {item.dob_mismatch_count}
                  </p>
                  {item.name_discrepancy_flagged && (
                    <p className="text-amber-800 font-semibold">
                      Name flag: {item.name_discrepancy_note || "Legal/display discrepancy"}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === item.id}
                    onClick={() => handleResolveIdentity(item, "approve")}
                    className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                  >
                    Approve KYC
                  </Button>
                  {item.name_discrepancy_flagged && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === item.id}
                      onClick={() => handleResolveIdentity(item, "clear_name_flag")}
                      className="h-8 rounded-lg text-[11px] font-bold"
                    >
                      Clear Flag
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === item.id}
                    onClick={() => handleResolveIdentity(item, "reject")}
                    className="h-8 rounded-lg border-rose-300 text-rose-700 text-[11px] font-bold"
                  >
                    <UserX className="w-3.5 h-3.5 mr-1" />
                    Reject
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {referralSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
              <div className="rounded-2xl bg-white border border-brand-navy/10 p-4">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Issued</p>
                <p className="font-heading text-2xl font-extrabold text-brand-navy">
                  {referralSummary.issued_count}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-brand-navy/10 p-4">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Available</p>
                <p className="font-heading text-2xl font-extrabold text-emerald-700">
                  {referralSummary.available_count}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-brand-navy/10 p-4">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">Redeemed</p>
                <p className="font-heading text-2xl font-extrabold text-brand-blue">
                  {referralSummary.redeemed_count}
                </p>
              </div>
              <div className="rounded-2xl bg-white border border-brand-navy/10 p-4">
                <p className="text-[10px] font-bold uppercase text-muted-foreground">
                  Discount Cost
                </p>
                <p className="font-heading text-2xl font-extrabold text-brand-coral">
                  £{referralSummary.realised_discount_cost}
                </p>
              </div>
            </div>
          )}

          {/* Grant Manual Voucher Form */}
          <form
            onSubmit={handleGrantReward}
            className="rounded-2xl bg-white border border-brand-navy/10 p-5 space-y-3"
          >
            <h3 className="text-xs font-bold uppercase tracking-wider text-brand-navy">
              Grant Manual Referral Voucher (Audited)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <select
                value={grantProfileId}
                onChange={(e) => setGrantProfileId(e.target.value)}
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/50"
              >
                <option value="">Select Member…</option>
                {users
                  .filter((u) => u.profile_id)
                  .map((u) => (
                    <option key={u.profile_id!} value={u.profile_id!}>
                      {u.display_name || u.email}
                    </option>
                  ))}
              </select>
              <select
                value={grantMingleId}
                onChange={(e) => setGrantMingleId(e.target.value)}
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/50"
              >
                <option value="">Qualifying Mingle…</option>
                {mingles.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.event_date})
                  </option>
                ))}
              </select>
              <select
                value={grantPercent}
                onChange={(e) => setGrantPercent(Number(e.target.value) as 10 | 15)}
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/50 font-bold"
              >
                <option value={10}>10% Single Referral</option>
                <option value={15}>15% Multi-Friend Referral</option>
              </select>
              <input
                value={grantReason}
                onChange={(e) => setGrantReason(e.target.value)}
                placeholder="Audit reason…"
                className="h-9 rounded-xl border border-border px-3 text-xs bg-[#FBF8F3]/50"
              />
            </div>
            <Button
              type="submit"
              disabled={granting}
              size="sm"
              className="rounded-xl bg-brand-coral hover:bg-brand-coral/90 text-white text-xs font-bold"
            >
              {granting ? "Granting…" : "Grant Voucher"}
            </Button>
          </form>

          {/* Vouchers List */}
          <div className="rounded-3xl bg-white border border-brand-navy/10 overflow-hidden">
            <div className="divide-y divide-brand-stone/20 text-xs">
              {rewards.length === 0 ? (
                <p className="p-8 text-center text-muted-foreground">No referral vouchers found.</p>
              ) : (
                rewards.map((rw) => (
                  <div
                    key={rw.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-bold text-brand-navy">
                        {rw.discount_percent}% Off
                      </span>{" "}
                      <span className="rounded-full bg-brand-navy/10 px-2 py-0.5 text-[10px] font-bold uppercase ml-1">
                        {rw.status}
                      </span>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Member: {rw.referrer_name || "—"} &bull; Mingle:{" "}
                        {rw.source_mingle_title || rw.source_mingle} &bull; Expires:{" "}
                        {rw.expires_at ? new Date(rw.expires_at).toLocaleDateString() : "—"}
                      </p>
                    </div>
                    {rw.status === "available" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyId === rw.id}
                        onClick={() => handleRevokeReward(rw.id)}
                        className="h-7 rounded-lg border-rose-200 text-rose-700 text-[11px] font-bold"
                      >
                        Revoke
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <SuspendMemberModal
        member={suspendTarget}
        submitting={suspendTarget !== null && busyId === suspendTarget.id}
        onClose={() => setSuspendTarget(null)}
        onConfirm={handleConfirmSuspend}
      />
    </div>
  );
}
