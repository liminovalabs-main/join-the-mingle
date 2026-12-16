"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, User as UserIcon, LogOut, Shield, Building2 } from "lucide-react";
import { MinglerLogo } from "@/components/brand/mingler-logo";
import { useAuth } from "@/context/auth-context";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { NotificationBell } from "@/components/layout/notification-bell";
import { cn } from "@/lib/utils";

interface NavLink {
  label: string;
  href: string;
}

const PUBLIC_LINKS: NavLink[] = [
  { label: "Mingles", href: "/browse" },
  { label: "How It Works", href: "/how-it-works" },
  { label: "About Us", href: "/about" },
];

export function Navbar() {
  const pathname = usePathname();
  const { isAuthenticated, isLoading, isMounted, user, profile, openModal, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const navLinkClass =
    "whitespace-nowrap text-xs lg:text-[13px] xl:text-sm font-bold uppercase tracking-[0.11em] xl:tracking-[0.13em] text-brand-ivory/80 hover:text-brand-ivory transition-colors";

  const getInitials = (name?: string) => {
    if (!name) return "M";
    const parts = name.trim().split(" ");
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <header className="sticky top-0 z-50 bg-brand-navy/95 backdrop-blur-md border-b border-brand-ivory/10">
      {/* Universal Bring-A-Friend CTA on all pages */}
      <div className="bg-brand-coral py-2 px-4 text-center text-white text-xs sm:text-[13px] font-bold tracking-wide shadow-2xs">
        <Link
          href="/browse"
          className="inline-flex items-center justify-center gap-1.5 hover:underline"
        >
          <span>Invite a friend and mingle for less!</span>
          <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>

      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5 md:h-[84px]">
        {/* Brand Wordmark Logo */}
        <Link href="/" aria-label="mingler — Home" className="leading-none flex items-center shrink-0">
          <MinglerLogo useImage heightClass="h-9 sm:h-10 xl:h-11" size="text-2xl md:text-3xl" />
        </Link>

        {/* Desktop Navigation Links */}
        <div className="hidden items-center gap-3 lg:gap-4 xl:gap-6 md:flex">
          {PUBLIC_LINKS.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(navLinkClass, isActive && "text-brand-ivory")}
              >
                {link.label}
              </Link>
            );
          })}

          {/* Authentication State */}
          {!isMounted || isLoading ? (
            <div className="flex items-center gap-3 lg:gap-4">
              <div className="h-8 w-24 rounded-full bg-brand-ivory/10 animate-pulse" />
            </div>
          ) : isAuthenticated ? (
            <div className="flex items-center gap-2.5 lg:gap-3.5 xl:gap-4">
              {user?.role === "admin" && (
                <Link
                  href="/admin"
                  className="whitespace-nowrap flex items-center gap-1.5 text-xs lg:text-[13px] xl:text-sm font-bold uppercase tracking-[0.1em] xl:tracking-[0.12em] text-emerald-400 hover:text-emerald-300 transition-colors bg-emerald-950/40 border border-emerald-500/30 px-3 py-1.5 rounded-full"
                >
                  <Shield className="w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0" />
                  <span>Admin</span>
                </Link>
              )}

              {(user?.role === "venue_manager" || user?.role === "admin") && (
                <Link
                  href="/venue/dashboard"
                  className="whitespace-nowrap flex items-center gap-1.5 text-xs lg:text-[13px] xl:text-sm font-bold uppercase tracking-[0.1em] xl:tracking-[0.12em] text-brand-ivory/85 hover:text-brand-coral transition-colors"
                >
                  <Building2 className="w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0" />
                  <span>Venue Hub</span>
                </Link>
              )}

              <NotificationBell />

              <Link
                href="/my-mingler"
                className="whitespace-nowrap flex items-center gap-2 text-xs lg:text-[13px] xl:text-sm font-bold uppercase tracking-[0.1em] xl:tracking-[0.12em] text-brand-ivory hover:text-brand-coral transition-colors"
              >
                <Avatar className="h-7 w-7 xl:h-8 xl:w-8 border-brand-ivory/30 shrink-0">
                  {profile?.photo && (
                    <AvatarImage
                      src={profile.photo}
                      alt={profile.display_name || "Member avatar"}
                    />
                  )}
                  <AvatarFallback className="bg-brand-coral/20 text-brand-coral text-[11px]">
                    {getInitials(profile?.display_name || user?.email)}
                  </AvatarFallback>
                </Avatar>
                <span>My Mingler</span>
              </Link>

              <button
                type="button"
                onClick={() => logout()}
                className="whitespace-nowrap flex items-center gap-1.5 text-xs lg:text-[13px] xl:text-sm font-bold uppercase tracking-[0.1em] xl:tracking-[0.12em] text-brand-ivory/70 hover:text-brand-coral transition-colors cursor-pointer"
                title="Log out"
              >
                <LogOut className="w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0" />
                <span>Log out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3.5 lg:gap-5 xl:gap-6">
              <Link
                href="/partner"
                className="whitespace-nowrap hidden lg:inline-flex text-xs lg:text-[13px] xl:text-sm font-bold uppercase tracking-[0.11em] xl:tracking-[0.12em] text-brand-ivory/70 hover:text-brand-ivory transition-colors"
              >
                Partner With Us
              </Link>
              <button
                type="button"
                onClick={() => openModal("login")}
                className={`${navLinkClass} cursor-pointer`}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => openModal("register")}
                className="whitespace-nowrap rounded-full bg-brand-coral px-5 lg:px-6 py-2.5 text-xs lg:text-[13px] xl:text-sm font-bold uppercase tracking-[0.11em] xl:tracking-[0.12em] text-white transition-all hover:bg-brand-coral/90 shadow-md shadow-brand-coral/25 active:scale-95 cursor-pointer"
              >
                Join Mingler
              </button>
            </div>
          )}
        </div>

        {/* Mobile Hamburger Button */}
        <button
          className="text-brand-ivory p-2 md:hidden rounded-lg hover:bg-brand-ivory/10 transition-colors cursor-pointer"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
        >
          {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </nav>

      {/* Mobile Menu Dropdown matching Base44 */}
      {mobileMenuOpen && (
        <div className="space-y-1 border-t border-brand-ivory/10 bg-brand-navy px-5 py-5 md:hidden animate-in fade-in-0 slide-in-from-top-2 duration-150">
          {PUBLIC_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-3 text-sm font-bold uppercase tracking-[0.16em] text-brand-ivory/80 transition-colors hover:text-brand-ivory"
            >
              {link.label}
            </Link>
          ))}
          <div className="pt-4 border-t border-brand-ivory/10 space-y-3">
            {isAuthenticated ? (
              <>
                {user?.role === "admin" && (
                  <Link
                    href="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-3 px-3 py-2 text-sm font-bold uppercase tracking-[0.16em] text-emerald-400"
                  >
                    <Shield className="w-4 h-4" />
                    Founder Admin Portal
                  </Link>
                )}

                {(user?.role === "venue_manager" || user?.role === "admin") && (
                  <Link
                    href="/venue/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-3 px-3 py-2 text-sm font-bold uppercase tracking-[0.16em] text-brand-ivory"
                  >
                    <Building2 className="w-4 h-4 text-brand-coral" />
                    Venue Partner Hub
                  </Link>
                )}

                <Link
                  href="/my-mingler"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-3 py-2 text-sm font-bold uppercase tracking-[0.16em] text-brand-ivory"
                >
                  <UserIcon className="w-4 h-4 text-brand-coral" />
                  My Mingler Profile
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    logout();
                  }}
                  className="w-full text-left px-3 py-2 text-sm font-bold uppercase tracking-[0.16em] text-brand-coral"
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/partner"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2 text-sm font-bold uppercase tracking-[0.16em] text-brand-ivory/80 hover:text-brand-ivory"
                >
                  Partner With Us
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openModal("login");
                  }}
                  className="block w-full text-left px-3 py-2 text-sm font-bold uppercase tracking-[0.16em] text-brand-ivory/80 hover:text-brand-ivory cursor-pointer"
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openModal("register");
                  }}
                  className="block w-full text-center rounded-full bg-brand-coral py-3 text-xs font-bold uppercase tracking-[0.16em] text-white hover:bg-brand-coral/90 shadow-sm cursor-pointer"
                >
                  Join Mingler
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
