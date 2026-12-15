"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Copy,
  Edit3,
  ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminMingleOperatorItem,
  AdminVenueItem,
  MingleApprovalItem,
} from "@/types/admin";
import {
  deleteAdminMingle,
  duplicateAdminMingle,
  getAdminMingles,
  getAdminVenues,
  getPendingMingles,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import { resolveMediaUrl } from "@/lib/media";
import { MingleApprovalCard } from "@/components/admin/mingle-approval-card";
import { MingleEditorDrawer } from "@/components/admin/operator/mingle-editor-drawer";
import { MingleRosterDrawer } from "@/components/admin/operator/mingle-roster-drawer";
import { ConfirmDeleteModal } from "@/components/admin/operator/confirm-delete-modal";
import { Button } from "@/components/ui/button";

function AdminMinglesWorkspace() {
  const searchParams = useSearchParams();
  const inspectParam = searchParams.get("inspect");
  const createParam = searchParams.get("create");

  const [tab, setTab] = React.useState<"all" | "proposals">("all");
  const [mingles, setMingles] = React.useState<AdminMingleOperatorItem[]>([]);
  const [pendingMingles, setPendingMingles] = React.useState<MingleApprovalItem[]>([]);
  const [venues, setVenues] = React.useState<AdminVenueItem[]>([]);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [sortBy, setSortBy] = React.useState<"date" | "status" | "price">("date");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("desc");
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const [editorOpen, setEditorOpen] = React.useState(createParam === "1");
  const [editingMingle, setEditingMingle] = React.useState<AdminMingleOperatorItem | null>(null);
  const [rosterMingleId, setRosterMingleId] = React.useState<string | null>(inspectParam);
  const [deleteTarget, setDeleteTarget] = React.useState<AdminMingleOperatorItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    if (inspectParam) setRosterMingleId(inspectParam);
  }, [inspectParam]);

  React.useEffect(() => {
    if (createParam === "1") {
      setEditingMingle(null);
      setEditorOpen(true);
    }
  }, [createParam]);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, pRes, vRes] = await Promise.all([
        getAdminMingles(),
        getPendingMingles().catch(() => ({ success: false, results: [] })),
        getAdminVenues().catch(() => ({ success: false, results: [] })),
      ]);
      setMingles(mRes.results || []);
      setPendingMingles(pRes.results || []);
      setVenues(vRes.results || []);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDuplicate = async (m: AdminMingleOperatorItem) => {
    setBusyId(m.id);
    try {
      const res = await duplicateAdminMingle(m.id);
      toast.success(`Cloned "${m.title}" as draft "${res.mingle.title}"`);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAdminMingle(deleteTarget.id);
      toast.success(`Deleted "${deleteTarget.title}"`);
      setDeleteTarget(null);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const toggleSort = (col: "date" | "status" | "price") => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "price" ? "asc" : "desc");
    }
  };

  const filtered = React.useMemo(() => {
    const list = mingles.filter((m) => {
      if (statusFilter && m.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        (m.venue_name || "").toLowerCase().includes(q) ||
        m.experience_type.toLowerCase().includes(q)
      );
    });

    const STATUS_ORDER: Record<string, number> = {
      published: 1,
      approved: 2,
      submitted: 3,
      draft: 4,
      completed: 5,
      cancelled: 6,
    };

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === "date") {
        const aKey = `${a.event_date || ""}T${a.start_time || "00:00"}`;
        const bKey = `${b.event_date || ""}T${b.start_time || "00:00"}`;
        cmp = aKey.localeCompare(bKey);
      } else if (sortBy === "price") {
        cmp = parseFloat(String(a.ticket_price || "0")) - parseFloat(String(b.ticket_price || "0"));
      } else if (sortBy === "status") {
        cmp = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [mingles, statusFilter, search, sortBy, sortDir]);

  return (
    <div className="space-y-6 text-left">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy">
          Mingles &amp; Rosters
        </h1>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            type="button"
            variant="outline"
            onClick={loadData}
            className="rounded-xl border-brand-navy/20 bg-white text-xs font-bold h-10"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            type="button"
            onClick={() => {
              setEditingMingle(null);
              setEditorOpen(true);
            }}
            className="rounded-xl bg-brand-coral hover:bg-brand-coral/90 text-white text-xs font-bold h-10 px-4 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Create Mingle
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-brand-navy/10">
        <button
          type="button"
          onClick={() => setTab("all")}
          className={`relative px-4 py-3 text-xs sm:text-sm font-bold cursor-pointer ${
            tab === "all"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          All Mingles ({mingles.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("proposals")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold cursor-pointer ${
            tab === "proposals"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Pending Venue Proposals
          {pendingMingles.length > 0 && (
            <span className="rounded-full bg-brand-coral text-white px-2 py-0.5 text-[10px] font-extrabold">
              {pendingMingles.length}
            </span>
          )}
        </button>
      </div>

      {tab === "all" && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="rounded-2xl bg-white border border-brand-navy/10 p-3.5 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by title, venue, or category…"
                className="w-full h-9 rounded-xl border border-border pl-9 pr-3 text-xs bg-[#FBF8F3]/50"
              />
            </div>
            <select
              aria-label="Filter experiences by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-xl border border-border px-3 text-xs font-semibold bg-[#FBF8F3]/50"
            >
              <option value="">All Statuses</option>
              <option value="published">Published</option>
              <option value="completed">Completed</option>
              <option value="draft">Draft</option>
              <option value="submitted">Submitted</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <select
              aria-label="Sort mingles"
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [col, dir] = e.target.value.split(":") as [
                  "date" | "status" | "price",
                  "asc" | "desc"
                ];
                setSortBy(col);
                setSortDir(dir);
              }}
              className="h-9 rounded-xl border border-border px-3 text-xs font-semibold bg-[#FBF8F3]/50"
            >
              <option value="date:desc">Date: Latest first</option>
              <option value="date:asc">Date: Earliest first</option>
              <option value="status:asc">Status: Active first</option>
              <option value="price:asc">Price: Low to High</option>
              <option value="price:desc">Price: High to Low</option>
            </select>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
            </div>
          ) : (
            <div className="overflow-x-auto rounded-3xl border border-brand-navy/10 bg-white shadow-2xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="border-b border-brand-stone/30 bg-[#FBF8F3] text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3.5 font-bold text-brand-navy">Mingle &amp; Venue</th>
                    <th className="px-3 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort("date")}
                        className="inline-flex items-center gap-1 font-bold uppercase tracking-wider hover:text-brand-navy cursor-pointer"
                      >
                        <span>Date</span>
                        {sortBy === "date" ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="w-3 h-3 text-brand-coral" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-brand-coral" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-50" />
                        )}
                      </button>
                    </th>
                    <th className="px-3 py-3.5">
                      <button
                        type="button"
                        onClick={() => toggleSort("status")}
                        className="inline-flex items-center gap-1 font-bold uppercase tracking-wider hover:text-brand-navy cursor-pointer"
                      >
                        <span>Status</span>
                        {sortBy === "status" ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="w-3 h-3 text-brand-coral" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-brand-coral" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-50" />
                        )}
                      </button>
                    </th>
                    <th className="px-3 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort("price")}
                        className="inline-flex items-center justify-end gap-1 font-bold uppercase tracking-wider hover:text-brand-navy cursor-pointer ml-auto"
                      >
                        <span>Price</span>
                        {sortBy === "price" ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="w-3 h-3 text-brand-coral" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-brand-coral" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-50" />
                        )}
                      </button>
                    </th>
                    <th className="px-3 py-3.5 text-right">Cap / Min</th>
                    <th className="px-3 py-3.5">Flags</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-stone/20 tabular-nums">
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                        No Mingles match your filters.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((m) => (
                      <tr key={m.id} className="hover:bg-[#FBF8F3]/60 transition-colors">
                        <th scope="row" className="px-4 py-3.5 font-semibold text-brand-navy">
                          <div className="flex items-center gap-3">
                            {m.hero_image ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={resolveMediaUrl(m.hero_image)}
                                alt={m.title}
                                className="w-10 h-10 rounded-xl object-cover border border-brand-navy/10 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-[#FBF8F3] border border-brand-navy/10 flex items-center justify-center text-muted-foreground shrink-0">
                                <ImageIcon className="w-4 h-4" />
                              </div>
                            )}
                            <div>
                              <div>{m.title}</div>
                              <div className="text-[11px] font-normal text-muted-foreground">
                                {m.venue_name} &bull; {m.experience_type}
                              </div>
                            </div>
                          </div>
                        </th>
                        <td className="px-3 py-3.5 whitespace-nowrap">
                          <div>{m.event_date}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {(m.start_time || "").slice(0, 5)}
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              m.status === "published"
                                ? "bg-brand-blue/10 text-brand-blue"
                                : m.status === "completed"
                                ? "bg-emerald-50 text-emerald-700"
                                : m.status === "cancelled"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-stone-100 text-stone-700"
                            }`}
                          >
                            {m.status}
                          </span>
                        </td>
                        <td className="px-3 py-3.5 text-right font-semibold">£{m.ticket_price}</td>
                        <td className="px-3 py-3.5 text-right">
                          {m.capacity} / {m.min_attendance ?? "—"}
                        </td>
                        <td className="px-3 py-3.5">
                          <div className="flex flex-wrap gap-1">
                            {m.is_curated && (
                              <span className="rounded bg-brand-navy/10 px-1.5 py-0.5 text-[10px] font-bold text-brand-navy">
                                Curated
                              </span>
                            )}
                            {m.booking_fee_enabled && (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                +Fee
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setRosterMingleId(m.id)}
                              className="h-8 rounded-lg text-[11px] font-bold"
                            >
                              <Users className="w-3.5 h-3.5 mr-1" />
                              Roster
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingMingle(m);
                                setEditorOpen(true);
                              }}
                              className="h-8 rounded-lg text-[11px] font-bold"
                            >
                              <Edit3 className="w-3.5 h-3.5 mr-1" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === m.id}
                              onClick={() => handleDuplicate(m)}
                              title="Clone as draft"
                              className="h-8 rounded-lg px-2"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === m.id}
                              onClick={() => setDeleteTarget(m)}
                              title={`Delete ${m.title}`}
                              className="h-8 rounded-lg px-2 border-brand-coral/40 text-brand-coral hover:bg-brand-coral hover:text-white transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "proposals" && (
        <div className="space-y-4">
          {pendingMingles.length === 0 ? (
            <div className="rounded-3xl bg-white p-12 border border-brand-navy/10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold font-heading text-brand-navy">
                Proposals Queue Clear
              </h3>
              <p className="text-xs text-muted-foreground">
                All venue-submitted experience proposals have been reviewed.
              </p>
            </div>
          ) : (
            pendingMingles.map((m) => (
              <MingleApprovalCard
                key={m.id}
                mingle={m}
                onDecided={() => loadData()}
              />
            ))
          )}
        </div>
      )}

      <MingleEditorDrawer
        open={editorOpen}
        mingle={editingMingle}
        venues={venues}
        onClose={() => setEditorOpen(false)}
        onSaved={loadData}
      />

      <MingleRosterDrawer
        mingleId={rosterMingleId}
        onClose={() => setRosterMingleId(null)}
        onMutated={loadData}
      />

      <ConfirmDeleteModal
        open={deleteTarget !== null}
        title="Delete Mingle"
        itemName={deleteTarget ? `${deleteTarget.title} (${deleteTarget.event_date})` : ""}
        description="This permanently deletes the Mingle and logs the action in the Admin Audit Log. Mingles with active paid bookings cannot be deleted until those bookings are cancelled or refunded."
        submitting={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

export default function AdminMinglesPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      }
    >
      <AdminMinglesWorkspace />
    </React.Suspense>
  );
}
