"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Calendar,
  Check,
  ExternalLink,
  Loader2,
  Mail,
  Search,
  Share2,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { OverlappingCirclesMark } from "@/components/brand/mingler-logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ReportDialog } from "@/components/interactions/report-dialog";
import {
  Connection,
  disconnectConnection,
  getFriends,
  getMyConnections,
  respondFriendRequest,
  searchFriends,
  sendFriendRequest,
  updateConnectionNotifications,
  updateConnectionSharing,
} from "@/lib/api/interactions";
import { extractErrorMessage } from "@/lib/api/client";
import { formatAvatarUrl } from "@/lib/constants/images";
import { calcAgeGroupFromDob, calcAgeGroup } from "@/lib/utils/age";
import { formatDate } from "@/lib/utils/format";
import { PublicProfile } from "@/types/auth";
import { FriendRequestItem, FriendSearchCandidate } from "@/types/friend";

interface EnrichedConnection extends Connection {
  share_future_bookings?: boolean;
}

export function MemberConnectionsTab() {
  const [connections, setConnections] = useState<EnrichedConnection[]>([]);
  const [friends, setFriends] = useState<PublicProfile[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Friend finder states
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchResults, setSearchResults] = useState<FriendSearchCandidate[]>([]);
  const [sendingTarget, setSendingTarget] = useState<string | null>(null);
  const [lastInvitedEmail, setLastInvitedEmail] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [disconnectingId, setDisconnectingId] = useState<string | null>(null);

  const fetchAllSocial = useCallback(async () => {
    try {
      setLoading(true);
      const [connData, friendData] = await Promise.all([
        getMyConnections().catch(() => []),
        typeof getFriends === "function"
          ? getFriends().catch(() => ({
              success: false,
              friends: [],
              incoming_requests: [],
              outgoing_requests: [],
            }))
          : Promise.resolve({
              success: false,
              friends: [],
              incoming_requests: [],
              outgoing_requests: [],
            }),
      ]);
      setConnections(connData as EnrichedConnection[]);
      setFriends(friendData.friends || []);
      setIncomingRequests(friendData.incoming_requests || []);
      setOutgoingRequests(friendData.outgoing_requests || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllSocial();
  }, [fetchAllSocial]);

  const handleSearchMembers = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = query.trim();
    if (cleaned.length < 2) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }
    setSearching(true);
    setHasSearched(true);
    setLastInvitedEmail(null);
    try {
      const res = await searchFriends(cleaned);
      setSearchResults(res.results || []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSendByEmail = async () => {
    const cleaned = query.trim().toLowerCase();
    if (!cleaned.includes("@")) {
      toast.error("Enter a valid email address or search by name first.");
      return;
    }
    setSendingTarget(cleaned);
    try {
      const res = await sendFriendRequest({ target_email: cleaned });
      toast.success(
        res.message ||
          "Friend request sent! If they aren't on mingler yet, we've emailed an invitation."
      );
      setLastInvitedEmail(cleaned);
      setQuery("");
      setSearchResults([]);
      setHasSearched(false);
      await fetchAllSocial();
    } catch (err) {
      toast.error(extractErrorMessage(err) || "Could not send friend request.");
    } finally {
      setSendingTarget(null);
    }
  };

  const handleSendToProfile = async (candidate: FriendSearchCandidate) => {
    setSendingTarget(candidate.id);
    try {
      await sendFriendRequest({ to_profile_id: candidate.id });
      toast.success(`Friend request sent to ${candidate.display_name}!`);
      setSearchResults((prev) => prev.filter((p) => p.id !== candidate.id));
      await fetchAllSocial();
    } catch (err) {
      toast.error(extractErrorMessage(err) || "Could not send friend request.");
    } finally {
      setSendingTarget(null);
    }
  };

  const handleRespondRequest = async (reqId: string, action: "accept" | "decline") => {
    setRespondingId(reqId);
    try {
      await respondFriendRequest(reqId, action);
      toast.success(
        action === "accept"
          ? "Friend request accepted! You can now book and split mingles together."
          : "Friend request declined."
      );
      await fetchAllSocial();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setRespondingId(null);
    }
  };

  const handleToggleEventNotifications = async (conn: EnrichedConnection, nextVal: boolean) => {
    setConnections((prev) =>
      prev.map((c) => (c.id === conn.id ? { ...c, notify_on_my_events: nextVal } : c))
    );
    try {
      await updateConnectionNotifications(conn.id, nextVal);
      toast.success(
        nextVal
          ? `${conn.matched_profile.display_name} will be notified about Mingles you join.`
          : `Event notifications turned off for ${conn.matched_profile.display_name} (connection kept).`
      );
    } catch {
      toast.error("Could not update notification preference.");
    }
  };

  const handleToggleSharing = async (conn: EnrichedConnection, nextVal: boolean) => {
    setConnections((prev) =>
      prev.map((c) => (c.id === conn.id ? { ...c, share_future_bookings: nextVal } : c))
    );
    try {
      await updateConnectionSharing(conn.id, nextVal);
      toast.success(
        nextVal
          ? `Future mingle bookings shared with ${conn.matched_profile.display_name}.`
          : `Future booking sharing paused for ${conn.matched_profile.display_name}.`
      );
    } catch {
      toast.error("Could not update sharing preference.");
    }
  };

  const handleDisconnect = async (conn: EnrichedConnection) => {
    setDisconnectingId(conn.id);
    try {
      await disconnectConnection(conn.id);
      setConnections((prev) => prev.filter((c) => c.id !== conn.id));
      toast.success(
        `Disconnected silently from ${conn.matched_profile.display_name}. Sharing and invitations have stopped both ways.`
      );
    } catch (err) {
      toast.error(extractErrorMessage(err) || "Could not disconnect.");
    } finally {
      setDisconnectingId(null);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center">
        <div className="w-10 h-10 border-4 border-brand-coral border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Loading your connections…
        </p>
      </div>
    );
  }

  const isEmailQuery = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query.trim());

  return (
    <div className="text-left space-y-10">
      {/* ZONE 1: Real-Life Friends Finder & Incoming Friend Requests */}
      <section className="rounded-3xl border border-brand-navy/15 bg-white p-6 sm:p-7 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-coral">
              Friends You Know
            </span>
            <h2 className="font-heading text-xl font-extrabold text-brand-navy mt-0.5">
              Connect with real-life friends
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Search by email or display name to add friends on mingler for 1-click group bookings and
              split payments.
            </p>
          </div>
          {friends.length > 0 && (
            <Badge className="rounded-full bg-brand-navy text-brand-ivory px-3.5 py-1 text-xs font-bold self-start sm:self-center">
              {friends.length} {friends.length === 1 ? "friend" : "friends"}
            </Badge>
          )}
        </div>

        {/* Search & Email Dispatch Bar */}
        <form onSubmit={handleSearchMembers} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHasSearched(false);
              }}
              placeholder="Enter friend's email (e.g. sarah@email.com) or display name…"
              className="pl-10 h-11 rounded-xl bg-[#FBF8F3]/70"
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="submit"
              variant="outline"
              disabled={query.trim().length < 2 || searching}
              className="h-11 rounded-xl px-5 text-xs font-bold uppercase tracking-wider"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Search"}
            </Button>
            {isEmailQuery && (
              <Button
                type="button"
                variant="coral"
                isLoading={sendingTarget === query.trim().toLowerCase()}
                onClick={handleSendByEmail}
                className="h-11 rounded-xl px-5 text-xs font-bold uppercase tracking-wider"
              >
                <Mail className="w-3.5 h-3.5 mr-1.5" />
                Send Request / Invite
              </Button>
            )}
          </div>
        </form>

        {/* Live Search Results */}
        {searchResults.length > 0 && (
          <div className="space-y-2 rounded-2xl border border-border/70 bg-[#FBF8F3]/80 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Matching mingler members
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {searchResults.map((candidate) => {
                const alreadyFriend =
                  candidate.is_connected_friend || friends.some((f) => f.id === candidate.id);
                const alreadySent = outgoingRequests.some(
                  (r) => r.receiver?.id === candidate.id
                );
                return (
                  <div
                    key={candidate.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-white p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="h-9 w-9 shrink-0">
                        <AvatarImage
                          src={formatAvatarUrl(candidate.photo)}
                          alt={candidate.display_name}
                        />
                        <AvatarFallback className="bg-brand-coral/15 text-brand-coral text-xs font-bold">
                          {candidate.display_name?.slice(0, 2).toUpperCase() || "M"}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-brand-navy truncate">
                          {candidate.display_name}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {candidate.age_group || "mingler member"}
                        </p>
                      </div>
                    </div>
                    {alreadyFriend ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0">
                        <UserCheck className="w-3.5 h-3.5" /> Friends
                      </span>
                    ) : alreadySent ? (
                      <span className="text-xs font-semibold text-muted-foreground shrink-0">
                        Pending
                      </span>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="coral"
                        isLoading={sendingTarget === candidate.id}
                        onClick={() => handleSendToProfile(candidate)}
                        className="rounded-full h-8 px-3.5 text-xs font-bold shrink-0"
                      >
                        <UserPlus className="w-3.5 h-3.5 mr-1" /> Add Friend
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* External Friend Email Invite Card (when searched email is not yet registered) */}
        {hasSearched && !searching && searchResults.length === 0 && isEmailQuery && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-brand-blue/25 bg-brand-blue/5 p-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-brand-blue/15 text-brand-blue flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-brand-navy">
                  Invite External Friend via Email
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  <strong>{query.trim().toLowerCase()}</strong> isn&rsquo;t on mingler yet. Send them a
                  personal invitation link so you can connect and book mingles together.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="coral"
              size="sm"
              isLoading={sendingTarget === query.trim().toLowerCase()}
              onClick={handleSendByEmail}
              className="rounded-full px-5 text-xs font-bold shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5 mr-1.5" />
              Invite {query.trim().toLowerCase()}
            </Button>
          </div>
        )}

        {lastInvitedEmail && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900">
            <span className="flex items-center gap-2 font-semibold">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              Invitation &amp; friend link dispatched to <strong>{lastInvitedEmail}</strong>.
            </span>
            <button
              type="button"
              onClick={() => setLastInvitedEmail(null)}
              className="text-emerald-700 hover:text-emerald-950 font-bold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Incoming Friend Requests Tray */}
        {incomingRequests.length > 0 && (
          <div className="space-y-3 rounded-2xl border border-brand-coral/30 bg-brand-coral/5 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-coral">
              Incoming Friend Requests ({incomingRequests.length})
            </p>
            <div className="space-y-2.5">
              {incomingRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white border border-border/60 p-3.5"
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="h-10 w-10">
                      <AvatarImage
                        src={formatAvatarUrl(req.sender?.photo)}
                        alt={req.sender?.display_name}
                      />
                      <AvatarFallback className="bg-brand-navy/10 text-brand-navy text-xs font-bold">
                        {req.sender?.display_name?.slice(0, 2).toUpperCase() || "M"}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-bold text-brand-navy">
                        {req.sender?.display_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Wants to connect with you on mingler
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="coral"
                      disabled={respondingId === req.id}
                      onClick={() => handleRespondRequest(req.id, "accept")}
                      className="rounded-full h-8 px-4 text-xs font-bold"
                    >
                      <Check className="w-3.5 h-3.5 mr-1" /> Accept
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={respondingId === req.id}
                      onClick={() => handleRespondRequest(req.id, "decline")}
                      className="rounded-full h-8 px-3.5 text-xs font-semibold"
                    >
                      <X className="w-3.5 h-3.5 mr-1" /> Decline
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Accepted Friends List */}
        {friends.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Your Connected Friends
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {friends.map((friend) => (
                <div
                  key={friend.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-[#FBF8F3]/60 p-3.5"
                >
                  <Link href={`/people/${friend.id}`} className="flex items-center gap-3 min-w-0">
                    <Avatar className="h-10 w-10 border border-brand-navy/15 shrink-0">
                      <AvatarImage src={formatAvatarUrl(friend.photo)} alt={friend.display_name} />
                      <AvatarFallback className="bg-white text-brand-navy text-xs font-bold">
                        {friend.display_name?.slice(0, 2).toUpperCase() || "M"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-brand-navy truncate hover:text-brand-coral">
                        {friend.display_name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {friend.age_group || "Verified friend"}
                      </p>
                    </div>
                  </Link>
                  <Link href="/browse">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full h-8 px-3 text-[11px] font-bold"
                    >
                      Book Together
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ZONE 2: Mutual Post-Mingle Connections (Brief §10) */}
      <section className="space-y-5">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <OverlappingCirclesMark className="h-5 w-auto shrink-0" />
            <h2 className="font-heading text-xl sm:text-2xl font-black text-brand-navy">
              People I&rsquo;d Mingle With Again ({connections.length})
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Good company doesn&rsquo;t have to end with one mingle. Keep your connections going and
            discover more experiences together.
          </p>
        </div>

        {connections.length === 0 ? (
          <div className="rounded-3xl bg-white border border-border/70 p-10 text-center shadow-xs">
            <div className="w-16 h-16 mx-auto rounded-full bg-brand-coral/15 flex items-center justify-center text-brand-coral mb-4">
              <Users className="w-8 h-8" />
            </div>
            <h3 className="font-heading text-lg font-bold text-brand-navy mb-1.5">
              No connections yet
            </h3>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
              Your next great connection is just a mingle away. After attending an experience,
              privately select the people you&rsquo;d love to mingle with again &mdash; if the feeling
              is mutual, they&rsquo;ll appear here.
            </p>
            <div className="mt-6">
              <Link href="/browse">
                <Button className="rounded-full bg-brand-coral text-white font-bold hover:bg-brand-coral/90 text-xs px-6 h-10">
                  Browse Upcoming Mingles
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {connections.map((conn) => {
              const profile = conn.matched_profile;
              if (!profile) return null;

              const initials = profile.display_name
                ? profile.display_name
                    .split(" ")
                    .map((p: string) => p[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()
                : "M";

              const demographicAge = (profile as unknown as { date_of_birth?: string })
                .date_of_birth
                ? calcAgeGroupFromDob(
                    (profile as unknown as { date_of_birth?: string }).date_of_birth
                  )
                : (profile as unknown as { age?: number }).age
                ? calcAgeGroup((profile as unknown as { age?: number }).age)
                : profile.age_group || null;

              const meta = [demographicAge, profile.gender].filter(Boolean).join(" · ");

              return (
                <div
                  key={conn.id}
                  className="rounded-3xl bg-white border border-border/70 p-5 sm:p-6 shadow-xs space-y-4 transition-all hover:border-brand-coral/40"
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <Link href={`/people/${profile.id}`}>
                        <Avatar className="h-14 w-14 sm:h-16 sm:w-16 rounded-full border-2 border-brand-coral/30 shadow-xs cursor-pointer transition-transform hover:scale-105 shrink-0">
                          <AvatarImage
                            src={profile.photo || undefined}
                            alt={profile.display_name}
                            className="aspect-square object-cover"
                          />
                          <AvatarFallback className="bg-brand-stone/30 font-bold text-sm text-brand-navy">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                      </Link>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/people/${profile.id}`}
                            className="font-heading text-base sm:text-lg font-bold text-brand-navy hover:text-brand-coral transition-colors truncate"
                          >
                            {profile.display_name}
                          </Link>
                          <Badge
                            variant="secondary"
                            className="rounded-full bg-brand-coral/15 text-brand-coral border-brand-coral/30 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 inline-flex items-center gap-1.5"
                          >
                            <OverlappingCirclesMark className="h-3 w-auto" />
                            <span>Mutual connection</span>
                          </Badge>
                        </div>

                        {meta && (
                          <p className="text-xs text-muted-foreground mt-0.5 font-medium">{meta}</p>
                        )}

                        <div className="mt-2 flex items-center gap-2 text-xs text-brand-navy/70">
                          <Calendar className="w-3.5 h-3.5 text-brand-coral shrink-0" />
                          <span className="truncate">
                            Met at: <strong className="text-brand-navy">{conn.mingle_title}</strong>
                            {conn.mingle_date && ` (${formatDate(conn.mingle_date)})`}
                          </span>
                        </div>

                        {/* Voluntarily shared social profiles */}
                        <div className="mt-2.5 flex items-center gap-3 flex-wrap">
                          {profile.instagram_handle && (
                            <a
                              href={`https://instagram.com/${profile.instagram_handle.replace(
                                /^@/,
                                ""
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>@{profile.instagram_handle.replace(/^@/, "")}</span>
                            </a>
                          )}
                          {profile.linkedin_url && (
                            <a
                              href={profile.linkedin_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>LinkedIn</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                      <Link href={`/people/${profile.id}`}>
                        <Button
                          variant="outline"
                          className="rounded-full border-border/80 text-brand-navy font-bold text-xs h-9 px-4 hover:border-brand-coral hover:text-brand-coral"
                        >
                          View Profile
                        </Button>
                      </Link>
                      <Link href="/browse">
                        <Button
                          variant="coral"
                          className="rounded-full font-bold text-xs h-9 px-4"
                        >
                          <Sparkles className="w-3.5 h-3.5 mr-1" />
                          Invite to a Mingle
                        </Button>
                      </Link>
                    </div>
                  </div>

                  {/* Per-Connection Notification Toggle (Default ON), Privacy, Silent Disconnect & Report Bar */}
                  <div className="pt-3 border-t border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 text-brand-navy font-medium cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={conn.notify_on_my_events !== false}
                          onChange={(e) => handleToggleEventNotifications(conn, e.target.checked)}
                          className="rounded accent-brand-coral"
                        />
                        <span>
                          Notify {profile.display_name.split(" ")[0]} about Mingles I join
                        </span>
                      </label>

                      <label className="inline-flex items-center gap-2 text-muted-foreground cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(conn.share_future_bookings)}
                          onChange={(e) => handleToggleSharing(conn, e.target.checked)}
                          className="rounded accent-brand-coral"
                        />
                        <Share2 className="w-3.5 h-3.5 text-brand-navy/70" />
                        <span>Share future bookings</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        disabled={disconnectingId === conn.id}
                        onClick={() => handleDisconnect(conn)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-rose-600 transition-colors cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>{disconnectingId === conn.id ? "Disconnecting…" : "Disconnect"}</span>
                      </button>

                      <ReportDialog
                        profileId={profile.id}
                        profileName={profile.display_name}
                        mingleId={conn.mingle_id}
                        label="Report"
                        onReported={fetchAllSocial}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
