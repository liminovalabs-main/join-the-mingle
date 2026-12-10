"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Building2,
  Calendar,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Landmark,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldAlert,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { MinglerLogo } from "@/components/brand/mingler-logo";
import { AdminCommandPalette } from "@/components/admin/shell/admin-command-palette";
import { getAdminActionCenter, getSystemHealth } from "@/lib/api/admin";
import { AdminActionCenterCounts } from "@/types/admin";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  exact?: boolean;
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, logout } = useAuth();

  const [collapsed, setCollapsed] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [counts, setCounts] = React.useState<AdminActionCenterCounts | null>(null);
  const [healthStatus, setHealthStatus] = React.useState<"healthy" | "degraded" | "checking">(
    "checking"
  );
  const mobileDrawerRef = React.useRef<HTMLDialogElement | null>(null);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(() => {
    let active = true;
    getAdminActionCenter()
      .then((res) => {
        if (active && res.counts) setCounts(res.counts);
      })
      .catch(() => {});
    getSystemHealth()
      .then((res) => {
        if (active) setHealthStatus(res.status === "healthy" ? "healthy" : "degraded");
      })
      .catch(() => {
        if (active) setHealthStatus("degraded");
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const analyticsNav: NavItem[] = [
    { href: "/admin", label: "Executive Overview", icon: BarChart3, exact: true },
    {
      href: "/admin/analytics/mingles",
      label: "Mingle Performance",
      icon: Activity,
      badge: counts?.at_risk_mingles,
    },
    {
      href: "/admin/analytics/pipeline",
      label: "7 / 14 / 30d Pipeline",
      icon: CalendarClock,
    },
    {
      href: "/admin/analytics/cohorts",
      label: "Retention & Venues",
      icon: Users,
    },
    {
      href: "/admin/analytics/financials",
      label: "Financial P&L Bridge",
      icon: Landmark,
    },
  ];

  const operatorNav: NavItem[] = [
    {
      href: "/admin/mingles",
      label: "Mingles & Rosters",
      icon: Calendar,
      badge: counts?.pending_mingle_proposals,
    },
    {
      href: "/admin/bookings",
      label: "Bookings & 24h Holds",
      icon: Ticket,
      badge: counts?.active_24h_holds,
    },
    {
      href: "/admin/venues",
      label: "Venues & Enquiries",
      icon: Building2,
      badge: (counts?.pending_venues || 0) + (counts?.new_partner_enquiries || 0),
    },
    {
      href: "/admin/members",
      label: "Members, KYC & Referrals",
      icon: Users,
      badge: counts?.pending_identity_reviews,
    },
    {
      href: "/admin/trust-safety",
      label: "Safety, SMS & Feedback",
      icon: ShieldAlert,
      badge: (counts?.open_safety_reports || 0) + (counts?.open_support_enquiries || 0),
    },
    {
      href: "/admin/settings",
      label: "Settings & Audit Log",
      icon: Settings,
    },
  ];

  const isNavActive = (item: NavItem) => {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname?.startsWith(`${item.href}/`);
  };

  const currentTitle =
    [...analyticsNav, ...operatorNav].find((item) => isNavActive(item))?.label ||
    "Admin Console";

  const currentGroup = analyticsNav.some((item) => isNavActive(item))
    ? "Executive Intelligence (Read-Only)"
    : "Operator Management";

  const handleSignOut = async () => {
    await logout();
    router.push("/admin/login");
  };

  const openMobileDrawer = () => {
    if (mobileDrawerRef.current && !mobileDrawerRef.current.open) {
      mobileDrawerRef.current.showModal?.();
    }
  };

  const closeMobileDrawer = () => {
    if (mobileDrawerRef.current?.open) {
      mobileDrawerRef.current.close();
    }
  };

  const renderSidebarLinks = (isMobile = false) => (
    <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
      {/* Command Search Button */}
      {(!collapsed || isMobile) && (
        <button
          type="button"
          onClick={() => {
            if (isMobile) closeMobileDrawer();
            setPaletteOpen(true);
          }}
          className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-brand-ivory/15 bg-white/5 px-3.5 py-2.5 text-sm text-brand-ivory/75 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5 truncate">
            <Search className="w-4 h-4 text-brand-coral shrink-0" />
            <span className="truncate">Quick jump…</span>
          </span>
          <kbd className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-mono text-brand-ivory/80">
            ⌘K
          </kbd>
        </button>
      )}

      {/* Group 1: Read-Only Executive Intelligence */}
      <div className="space-y-1.5">
        {(!collapsed || isMobile) && (
          <p className="px-3.5 pb-1 text-[11px] font-extrabold uppercase tracking-[0.18em] text-brand-ivory/50">
            Executive Intelligence
          </p>
        )}
        {analyticsNav.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={isMobile ? closeMobileDrawer : undefined}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition-all ${
                active
                  ? "bg-brand-coral text-white shadow-sm shadow-brand-coral/25"
                  : "text-brand-ivory/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
              </span>
              {(!collapsed || isMobile) && item.badge ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                    active ? "bg-white text-brand-coral" : "bg-amber-400/20 text-amber-300"
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>

      {/* Group 2: Operator Management */}
      <div className="space-y-1.5 pt-3 border-t border-brand-ivory/10">
        {(!collapsed || isMobile) && (
          <p className="px-3.5 pb-1 text-[11px] font-extrabold uppercase tracking-[0.18em] text-brand-ivory/50">
            Operator Management
          </p>
        )}
        {operatorNav.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={isMobile ? closeMobileDrawer : undefined}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition-all ${
                active
                  ? "bg-brand-coral text-white shadow-sm shadow-brand-coral/25"
                  : "text-brand-ivory/80 hover:bg-white/10 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
              </span>
              {(!collapsed || isMobile) && item.badge ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                    active ? "bg-white text-brand-coral" : "bg-brand-coral/25 text-brand-coral"
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh flex bg-[#FBF8F3] text-brand-navy">
      {/* Desktop Standalone Navy Sidebar */}
      <aside
        aria-label="Admin Console Navigation"
        className={`hidden lg:flex flex-col shrink-0 bg-brand-navy text-brand-ivory border-r border-brand-ivory/10 transition-all duration-200 sticky top-0 h-dvh ${
          collapsed ? "w-[80px]" : "w-[280px]"
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-4 h-16 border-b border-brand-ivory/10">
          {!collapsed && (
            <Link href="/admin" className="flex items-center gap-2.5 min-w-0">
              <MinglerLogo useImage heightClass="h-7" />
              <span className="rounded-md bg-brand-coral/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-brand-coral shrink-0">
                Admin
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-2 text-brand-ivory/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer mx-auto lg:mx-0"
          >
            {collapsed ? <ChevronRight className="w-[18px] h-[18px]" /> : <ChevronLeft className="w-[18px] h-[18px]" />}
          </button>
        </div>

        {renderSidebarLinks(false)}

        {/* Sidebar Footer */}
        <div className="border-t border-brand-ivory/10 p-3.5 space-y-2.5">
          {!collapsed && (
            <div className="flex items-center justify-between px-2 py-1 text-xs text-brand-ivory/70">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    healthStatus === "healthy"
                      ? "bg-emerald-400"
                      : healthStatus === "degraded"
                      ? "bg-amber-400"
                      : "bg-brand-ivory/40 animate-pulse"
                  }`}
                />
                API {healthStatus === "healthy" ? "Operational" : healthStatus}
              </span>
              <Link
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-brand-ivory/85 hover:text-brand-coral font-semibold"
              >
                <span>Live Site</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2.5">
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold text-brand-ivory truncate">
                  {profile?.display_name || "Founder Admin"}
                </p>
                <p className="text-xs text-brand-ivory/60 truncate">{user?.email}</p>
              </div>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out of Admin Console"
              className="rounded-lg p-2 text-brand-ivory/75 hover:bg-rose-500/20 hover:text-rose-300 transition-colors cursor-pointer shrink-0 mx-auto lg:mx-0"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top-Layer Navigation Drawer (<dialog> per Modern Web Guidance) */}
      <dialog
        ref={mobileDrawerRef}
        aria-label="Mobile Admin Navigation"
        onClick={(e) => {
          if (e.target === mobileDrawerRef.current) closeMobileDrawer();
        }}
        className="m-0 h-dvh max-h-none w-[min(82vw,18rem)] bg-brand-navy text-brand-ivory p-0 backdrop:bg-black/50 lg:hidden"
      >
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between px-4 h-16 border-b border-brand-ivory/10">
            <div className="flex items-center gap-2">
              <MinglerLogo useImage heightClass="h-6" />
              <span className="rounded-md bg-brand-coral/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-widest text-brand-coral">
                Admin
              </span>
            </div>
            <button
              type="button"
              onClick={closeMobileDrawer}
              aria-label="Close navigation menu"
              className="rounded-lg p-1.5 text-brand-ivory/70 hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderSidebarLinks(true)}
          <div className="border-t border-brand-ivory/10 p-3 flex items-center justify-between">
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-ivory/80"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Live Site
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 text-xs font-bold text-rose-300"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </dialog>

      {/* Fluid Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Command Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-brand-navy/10 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={openMobileDrawer}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-xl border border-border p-2 text-brand-navy hover:bg-[#FBF8F3]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand-coral truncate">
                {currentGroup}
              </p>
              <h1 className="font-heading text-base sm:text-lg font-extrabold text-brand-navy truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-border/80 bg-[#FBF8F3] px-3 py-1.5 text-xs font-semibold text-brand-navy hover:border-brand-coral transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-brand-coral" />
              <span className="hidden sm:inline">Search Console</span>
              <kbd className="hidden sm:inline rounded bg-white border border-border px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                ⌘K
              </kbd>
            </button>

            <Link
              href="/admin/mingles?create=1"
              className="hidden md:inline-flex items-center gap-1.5 rounded-xl bg-brand-navy text-brand-ivory px-3.5 py-2 text-xs font-bold hover:bg-brand-navy/90 transition-colors"
            >
              + New Mingle
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>

      <AdminCommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
