"use client";

import * as React from "react";
import {
  Building2,
  CheckCircle2,
  Edit3,
  ImageIcon,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminPartnerEnquiryItem,
  AdminVenueItem,
  VenueApprovalItem,
} from "@/types/admin";
import {
  deleteAdminVenue,
  getAdminPartnerEnquiries,
  getAdminVenues,
  getPendingVenues,
  updateAdminPartnerEnquiry,
} from "@/lib/api/admin";
import { extractErrorMessage } from "@/lib/api/client";
import { resolveMediaUrl } from "@/lib/media";
import { VenueApprovalCard } from "@/components/admin/venue-approval-card";
import { VenueEditorDrawer } from "@/components/admin/operator/venue-editor-drawer";
import { ConfirmDeleteModal } from "@/components/admin/operator/confirm-delete-modal";
import { Button } from "@/components/ui/button";

export default function AdminVenuesPage() {
  const [tab, setTab] = React.useState<"directory" | "pending" | "enquiries">("directory");
  const [venues, setVenues] = React.useState<AdminVenueItem[]>([]);
  const [pendingVenues, setPendingVenues] = React.useState<VenueApprovalItem[]>([]);
  const [enquiries, setEnquiries] = React.useState<AdminPartnerEnquiryItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editingVenue, setEditingVenue] = React.useState<AdminVenueItem | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<AdminVenueItem | null>(null);
  const [cascadeDelete, setCascadeDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [busyEnquiryId, setBusyEnquiryId] = React.useState<string | null>(null);
  const [enquiryNotes, setEnquiryNotes] = React.useState<Record<string, string>>({});

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [vRes, pRes, eRes] = await Promise.all([
        getAdminVenues(),
        getPendingVenues().catch(() => ({ success: false, results: [] })),
        getAdminPartnerEnquiries().catch(() => ({ success: false, results: [] })),
      ]);
      setVenues(vRes.results || []);
      setPendingVenues(pRes.results || []);
      setEnquiries(eRes.results || []);
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUpdateEnquiryStatus = async (id: string, status: string, notes?: string) => {
    setBusyEnquiryId(id);
    try {
      await updateAdminPartnerEnquiry(id, {
        status,
        ...(notes !== undefined ? { admin_notes: notes } : {}),
      });
      toast.success(`Partner enquiry updated (${status})`);
      await loadData();
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusyEnquiryId(null);
    }
  };

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-brand-navy">
          Partner Venues
        </h1>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={loadData}
            className="rounded-xl border-brand-navy/20 bg-white text-xs font-bold h-10 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            type="button"
            onClick={() => {
              setEditingVenue(null);
              setEditorOpen(true);
            }}
            className="rounded-xl bg-brand-coral hover:bg-brand-coral/90 text-white text-xs font-bold h-10 px-4 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 mr-1.5 shrink-0" />
            Add Partner Venue
          </Button>
        </div>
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
          Partner Directory ({venues.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("pending")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "pending"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          Pending Approvals
          {pendingVenues.length > 0 && (
            <span className="rounded-full bg-brand-coral text-white px-2 py-0.5 text-[10px] font-extrabold">
              {pendingVenues.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab("enquiries")}
          className={`relative inline-flex items-center gap-1.5 px-4 py-3 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer ${
            tab === "enquiries"
              ? "text-brand-navy after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-brand-coral"
              : "text-muted-foreground hover:text-brand-navy"
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          Partner Enquiries ({enquiries.length})
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-brand-coral" />
        </div>
      ) : tab === "directory" ? (
        <div className="overflow-x-auto rounded-3xl border border-brand-navy/10 bg-white shadow-2xs">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="border-b border-brand-stone/30 bg-[#FBF8F3] text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3.5 font-bold text-brand-navy">Venue</th>
                <th className="px-3 py-3.5">Area &amp; Category</th>
                <th className="px-3 py-3.5">Status</th>
                <th className="px-3 py-3.5 text-right">Commission</th>
                <th className="px-3 py-3.5 text-right">Mingles</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-stone/20 tabular-nums">
              {venues.map((v) => (
                <tr key={v.id} className="hover:bg-[#FBF8F3]/60 transition-colors">
                  <th scope="row" className="px-4 py-3.5 font-semibold text-brand-navy">
                    <div className="flex items-center gap-3">
                      {v.hero_image ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={resolveMediaUrl(v.hero_image)}
                          alt={v.name}
                          className="w-10 h-10 rounded-xl object-cover border border-brand-navy/10 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-[#FBF8F3] border border-brand-navy/10 flex items-center justify-center text-muted-foreground shrink-0">
                          <ImageIcon className="w-4 h-4" />
                        </div>
                      )}
                      <div>
                        <div>{v.name}</div>
                        <div className="text-[11px] font-normal text-muted-foreground">
                          {v.address} {v.postcode}
                        </div>
                      </div>
                    </div>
                  </th>
                  <td className="px-3 py-3.5">
                    <div>{v.area}</div>
                    <div className="text-[11px] text-muted-foreground">{v.category}</div>
                  </td>
                  <td className="px-3 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        v.status === "approved"
                          ? "bg-emerald-50 text-emerald-700"
                          : v.status === "pending"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {v.status}
                    </span>
                  </td>
                  <td className="px-3 py-3.5 text-right font-bold text-brand-navy">
                    {v.commission_rate.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3.5 text-right">{v.mingles_count}</td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingVenue(v);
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
                        onClick={() => {
                          setDeleteTarget(v);
                          setCascadeDelete(false);
                        }}
                        title={`Delete ${v.name}`}
                        className="h-8 rounded-lg px-2.5 text-[11px] font-bold border-brand-coral/40 text-brand-coral hover:bg-brand-coral hover:text-white transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5 mr-1" />
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === "pending" ? (
        <div className="space-y-4">
          {pendingVenues.length === 0 ? (
            <div className="rounded-3xl bg-white p-12 border border-brand-navy/10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold font-heading text-brand-navy">
                Venue Approvals Clear
              </h3>
              <p className="text-xs text-muted-foreground">
                No pending venue partner applications require review.
              </p>
            </div>
          ) : (
            pendingVenues.map((v) => (
              <VenueApprovalCard key={v.id} venue={v} onDecided={() => loadData()} />
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {enquiries.length === 0 ? (
            <div className="rounded-3xl bg-white p-12 border border-brand-navy/10 text-center text-xs text-muted-foreground">
              No inbound partner venue enquiries yet.
            </div>
          ) : (
            enquiries.map((e) => (
              <div
                key={e.id}
                className="rounded-2xl bg-white border border-brand-navy/10 p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-heading text-sm font-extrabold text-brand-navy">
                      {e.venue_name}
                    </span>
                    <span className="rounded-full bg-brand-navy/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-brand-navy">
                      {e.status}
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    {e.contact_name} &bull; {e.email} {e.phone ? `· ${e.phone}` : ""} &bull;{" "}
                    {e.area}
                  </p>
                  {e.message && <p className="text-brand-navy/85 pt-1">{e.message}</p>}
                  <div className="pt-2 flex flex-col sm:flex-row gap-2 max-w-xl">
                    <input
                      value={enquiryNotes[e.id] ?? e.admin_notes ?? ""}
                      onChange={(ev) =>
                        setEnquiryNotes((prev) => ({ ...prev, [e.id]: ev.target.value }))
                      }
                      placeholder="Add partner onboarding notes…"
                      className="flex-1 h-8 rounded-lg border border-border px-2.5 text-xs bg-[#FBF8F3]/60"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyEnquiryId === e.id}
                      onClick={() =>
                        handleUpdateEnquiryStatus(
                          e.id,
                          e.status,
                          enquiryNotes[e.id] ?? e.admin_notes ?? ""
                        )
                      }
                      className="h-8 rounded-lg text-[11px] font-bold shrink-0"
                    >
                      Save Note
                    </Button>
                  </div>
                </div>

                <select
                  aria-label={`Status for ${e.venue_name}`}
                  disabled={busyEnquiryId === e.id}
                  value={e.status}
                  onChange={(ev) => handleUpdateEnquiryStatus(e.id, ev.target.value)}
                  className="h-9 rounded-xl border border-border px-3 text-xs font-bold bg-[#FBF8F3] shrink-0"
                >
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="onboarded">Onboarded</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            ))
          )}
        </div>
      )}

      <VenueEditorDrawer
        open={editorOpen}
        venue={editingVenue}
        onClose={() => setEditorOpen(false)}
        onSaved={loadData}
      />

      <ConfirmDeleteModal
        open={deleteTarget !== null}
        title="Delete Partner Venue"
        itemName={deleteTarget?.name || ""}
        description={
          deleteTarget && deleteTarget.mingles_count > 0
            ? `This venue has ${deleteTarget.mingles_count} linked ${
                deleteTarget.mingles_count === 1 ? "Mingle" : "Mingles"
              }. Venues with active paid bookings cannot be deleted.`
            : "This action permanently removes the partner venue from Mingler and logs the deletion in the Admin Audit Log."
        }
        cascadeLabel={
          deleteTarget && deleteTarget.mingles_count > 0
            ? `Also delete ${deleteTarget.mingles_count} linked ${
                deleteTarget.mingles_count === 1 ? "Mingle" : "Mingles"
              } with no active bookings`
            : undefined
        }
        cascadeChecked={cascadeDelete}
        onCascadeChange={setCascadeDelete}
        submitting={deleting}
        onClose={() => {
          setDeleteTarget(null);
          setCascadeDelete(false);
        }}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await deleteAdminVenue(deleteTarget.id, cascadeDelete);
            toast.success(`Deleted "${deleteTarget.name}"`);
            setDeleteTarget(null);
            setCascadeDelete(false);
            await loadData();
          } catch (err: unknown) {
            toast.error(extractErrorMessage(err));
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
