"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Building2,
  Calendar,
  CalendarClock,
  Landmark,
  Search,
  Settings,
  ShieldAlert,
  Ticket,
  Users,
  X,
} from "lucide-react";

interface CommandItem {
  id: string;
  label: string;
  section: "Executive Intelligence" | "Operator Management" | "Quick Actions";
  href: string;
  keywords: string;
  icon: React.ReactNode;
}

const COMMAND_ITEMS: CommandItem[] = [
  {
    id: "overview",
    label: "Executive Overview & Trends",
    section: "Executive Intelligence",
    href: "/admin",
    keywords: "dashboard kpi home overview revenue charts",
    icon: <BarChart3 className="w-4 h-4 text-brand-coral" />,
  },
  {
    id: "perf",
    label: "Mingle Performance & At-Risk Monitor",
    section: "Executive Intelligence",
    href: "/admin/analytics/mingles",
    keywords: "occupancy at risk no show ratings performance",
    icon: <Activity className="w-4 h-4 text-brand-blue" />,
  },
  {
    id: "pipeline",
    label: "7 / 14 / 30d Forward Pipeline",
    section: "Executive Intelligence",
    href: "/admin/analytics/pipeline",
    keywords: "forward pacing capacity deadline upcoming",
    icon: <CalendarClock className="w-4 h-4 text-brand-blue" />,
  },
  {
    id: "cohorts",
    label: "Retention Cohorts & Venue Payouts",
    section: "Executive Intelligence",
    href: "/admin/analytics/cohorts",
    keywords: "retention returning mutual connections venue payout settlement",
    icon: <Users className="w-4 h-4 text-emerald-600" />,
  },
  {
    id: "financials",
    label: "Financial P&L Waterfall Bridge",
    section: "Executive Intelligence",
    href: "/admin/analytics/financials",
    keywords: "pnl profit margin stripe fees vat accounting",
    icon: <Landmark className="w-4 h-4 text-emerald-600" />,
  },
  {
    id: "op-mingles",
    label: "Experiences, Proposals & Attendance Rosters",
    section: "Operator Management",
    href: "/admin/mingles",
    keywords: "create edit mingle curates no show roster clone",
    icon: <Calendar className="w-4 h-4 text-brand-coral" />,
  },
  {
    id: "op-bookings",
    label: "Bookings, 24h Holds, Refunds & Waitlists",
    section: "Operator Management",
    href: "/admin/bookings",
    keywords: "booking hold extend refund waitlist exception",
    icon: <Ticket className="w-4 h-4 text-brand-navy" />,
  },
  {
    id: "op-venues",
    label: "Partner Venues, Approvals & Enquiries",
    section: "Operator Management",
    href: "/admin/venues",
    keywords: "venue approve commission partner enquiry",
    icon: <Building2 className="w-4 h-4 text-brand-navy" />,
  },
  {
    id: "op-members",
    label: "Members CRM, Stripe KYC & Referral Vouchers",
    section: "Operator Management",
    href: "/admin/members",
    keywords: "member user suspend block kyc dob referral grant revoke",
    icon: <Users className="w-4 h-4 text-brand-navy" />,
  },
  {
    id: "op-safety",
    label: "Safety Reports, Targeted SMS & Support",
    section: "Operator Management",
    href: "/admin/trust-safety",
    keywords: "safety report sms broadcast twilio feedback support",
    icon: <ShieldAlert className="w-4 h-4 text-rose-600" />,
  },
  {
    id: "op-settings",
    label: "Commercial Settings, UK VAT & Audit Log",
    section: "Operator Management",
    href: "/admin/settings",
    keywords: "commission fee vat audit log health settings",
    icon: <Settings className="w-4 h-4 text-brand-navy" />,
  },
  {
    id: "qa-create",
    label: "+ Create New London Experience",
    section: "Quick Actions",
    href: "/admin/mingles?create=1",
    keywords: "new mingle add event create",
    icon: <Calendar className="w-4 h-4 text-brand-coral" />,
  },
];

interface AdminCommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function AdminCommandPalette({ open, onClose }: AdminCommandPaletteProps) {
  const router = useRouter();
  const dialogRef = React.useRef<HTMLDialogElement | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      }
      setQuery("");
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMAND_ITEMS;
    return COMMAND_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.section.toLowerCase().includes(q)
    );
  }, [query]);

  const handleSelect = (item: CommandItem) => {
    onClose();
    router.push(item.href);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      handleSelect(filtered[activeIndex]);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Admin Command Palette"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(92vw,36rem)] rounded-3xl border border-brand-navy/15 bg-white p-0 shadow-2xl backdrop:bg-brand-navy/50 backdrop:backdrop-blur-xs overflow-hidden"
    >
      <div className="flex items-center gap-3 border-b border-border/70 px-5 py-4">
        <Search className="w-4 h-4 text-brand-coral shrink-0" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Jump to analytics, events, bookings, members, or audit logs…"
          className="flex-1 bg-transparent text-sm text-brand-navy placeholder:text-muted-foreground focus:outline-none"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close command palette"
          className="rounded-lg p-1 text-muted-foreground hover:bg-brand-ivory hover:text-brand-navy cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="max-h-[60vh] overflow-y-auto p-2.5 space-y-1">
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            No matching admin destinations for &ldquo;{query}&rdquo;.
          </p>
        ) : (
          filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item)}
              onMouseEnter={() => setActiveIndex(idx)}
              className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                idx === activeIndex
                  ? "bg-brand-navy text-brand-ivory"
                  : "text-brand-navy hover:bg-[#FBF8F3]"
              }`}
            >
              <span className="flex items-center gap-2.5 font-semibold truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                  idx === activeIndex ? "text-brand-coral" : "text-muted-foreground"
                }`}
              >
                {item.section}
              </span>
            </button>
          ))
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border/60 bg-[#FBF8F3] px-5 py-2.5 text-[10px] font-semibold text-muted-foreground">
        <span>↑↓ Navigate &bull; ↵ Open &bull; Esc Close</span>
        <span>Mingler Admin Command</span>
      </div>
    </dialog>
  );
}
