import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { SiteChrome } from "@/components/layout/site-chrome";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { CohortsVenuesTab } from "@/components/admin/dashboard/cohorts-venues-tab";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import * as adminApi from "@/lib/api/admin";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
  useRouter: vi.fn(),
}));

vi.mock("@/context/auth-context", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/components/layout/navbar", () => ({
  Navbar: () => <nav data-testid="consumer-navbar">Consumer Navbar</nav>,
}));

vi.mock("@/components/layout/footer", () => ({
  Footer: () => <footer data-testid="consumer-footer">Consumer Footer</footer>,
}));

vi.mock("@/components/layout/cookie-banner", () => ({
  CookieBanner: () => <div data-testid="cookie-banner">Cookies</div>,
}));

vi.mock("@/components/layout/pending-feedback-banner", () => ({
  PendingFeedbackBanner: () => <div data-testid="feedback-banner">Feedback</div>,
}));

vi.mock("@/lib/api/admin", () => ({
  getAdminActionCenter: vi.fn(),
  getSystemHealth: vi.fn(),
}));

describe("Standalone Admin Shell & SiteChrome Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRouter).mockReturnValue({
      push: vi.fn(),
      replace: vi.fn(),
      refresh: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      prefetch: vi.fn(),
    });
    vi.mocked(useAuth).mockReturnValue({
      user: {
        id: "u-admin",
        email: "founder@mingler.co.uk",
        role: "admin",
        is_active: true,
        is_email_verified: true,
      },
      profile: null,
      tokens: null,
      isAuthenticated: true,
      isLoading: false,
      isMounted: true,
      role: "admin",
      activeModal: null,
      prefilledEmail: "",
      openModal: vi.fn(),
      closeModal: vi.fn(),
      saveSession: vi.fn(),
      initiateSocialAuth: vi.fn(),
      handleSocialCallback: vi.fn(),
      login: vi.fn(),
      register: vi.fn(),
      verifyEmail: vi.fn(),
      resendVerification: vi.fn(),
      requestPasswordReset: vi.fn(),
      verifyPasswordResetCode: vi.fn(),
      confirmPasswordReset: vi.fn(),
      updateProfile: vi.fn(),
      refreshProfile: vi.fn(),
      logout: vi.fn(),
    });
    vi.mocked(adminApi.getAdminActionCenter).mockResolvedValue({
      success: true,
      counts: {
        at_risk_mingles: 1,
        pending_venues: 2,
        pending_mingle_proposals: 1,
        pending_identity_reviews: 0,
        open_safety_reports: 1,
        new_partner_enquiries: 1,
        open_support_enquiries: 0,
        active_24h_holds: 3,
      },
    });
    vi.mocked(adminApi.getSystemHealth).mockResolvedValue({
      status: "ok",
      components: { database: "ok", cache: "ok" },
    });
  });

  it("suppresses consumer navbar, footer, cookie banner, and feedback banner on /admin routes", () => {
    vi.mocked(usePathname).mockReturnValue("/admin");

    render(
      <SiteChrome>
        <div data-testid="admin-content">Admin Content</div>
      </SiteChrome>
    );

    expect(screen.getByTestId("admin-content")).toBeDefined();
    expect(screen.queryByTestId("consumer-navbar")).toBeNull();
    expect(screen.queryByTestId("consumer-footer")).toBeNull();
    expect(screen.queryByTestId("cookie-banner")).toBeNull();
    expect(screen.queryByTestId("feedback-banner")).toBeNull();
  });

  it("renders consumer site chrome on public routes", () => {
    vi.mocked(usePathname).mockReturnValue("/");

    render(
      <SiteChrome>
        <div data-testid="home-content">Home Content</div>
      </SiteChrome>
    );

    expect(screen.getByTestId("home-content")).toBeDefined();
    expect(screen.getByTestId("consumer-navbar")).toBeDefined();
    expect(screen.getByTestId("consumer-footer")).toBeDefined();
  });

  it("renders standalone AdminShell with Executive Intelligence and Operator Management navigation", async () => {
    vi.mocked(usePathname).mockReturnValue("/admin");

    render(
      <AdminShell>
        <div>Executive Overview Body</div>
      </AdminShell>
    );

    expect(screen.getByText("Executive Overview Body")).toBeDefined();
    expect(screen.getAllByText(/Executive Intelligence/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Operator Management/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Retention & Venues/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Open Live Site/i).length).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(adminApi.getAdminActionCenter).toHaveBeenCalled();
    });
  });

  it("renders CohortsVenuesTab with retention metrics and partner venue payouts table", () => {
    render(
      <CohortsVenuesTab
        cohorts={{
          unique_presumed_attendees: 42,
          first_time_attendees: 24,
          returning_attendees: 18,
          repeat_attendance_rate_pct: 42.9,
          mutual_connections_count: 15,
          avg_experience_rating: 4.8,
          avg_venue_rating: 4.6,
          feedback_count: 20,
          attendance_buckets: [
            { bucket: "1 Mingle", members: 24 },
            { bucket: "2–3 Mingles", members: 14 },
            { bucket: "4+ Mingles", members: 4 },
          ],
        }}
        venueRankings={[
          {
            venue_id: "v-1",
            venue_name: "Mayfair Wine Cellar",
            area: "Mayfair",
            status: "approved",
            commission_rate: 10.0,
            completed_mingles: 4,
            upcoming_mingles: 2,
            presumed_attendees: 36,
            confirmed_seats: 36,
            gross_ticket_value: "1440.00",
            venue_commission: "144.00",
            venue_payout_owed: "1296.00",
            avg_venue_rating: 4.7,
            rating_count: 12,
          },
        ]}
      />
    );

    expect(screen.getByText("42.9%")).toBeDefined();
    expect(screen.getByText("Mayfair Wine Cellar")).toBeDefined();
    expect(screen.getAllByText("£1296.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: /Export Venue Payouts CSV/i })).toBeDefined();
  });
});
