import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import MingleDetailPage from "@/app/mingles/[id]/page";
import * as minglesApi from "@/lib/api/mingles";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "mingle-curated-1" }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: null,
    openModal: vi.fn(),
  }),
}));

vi.mock("@/lib/api/mingles", () => ({
  getMingle: vi.fn(),
  getMingleAttendees: vi.fn(),
  joinMingleWaitlist: vi.fn(),
  leaveMingleWaitlist: vi.fn(),
}));

describe("Mingle Detail 3-Tier Privacy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("test_visitor_omits_venue_name_shows_curated_badge_and_renders_placeholders_without_attendees_fetch", async () => {
    vi.mocked(minglesApi.getMingle).mockResolvedValue({
      id: "mingle-curated-1",
      title: "Curated Soho Cocktails",
      description: "An intimate evening.",
      experience_type: "cocktails",
      experience_type_display: "Cocktails",
      event_date: "2027-07-15",
      duration_minutes: 120,
      approximate_area: "Soho",
      ticket_price: "40.00",
      is_curated: true,
      referral_redeem_enabled: false,
      capacity: 12,
      hero_image: null,
      status: "published",
      spots_remaining: 4,
      is_sold_out: false,
      confirmed_attendees_count: 8,
      created_at: "2026-12-01T00:00:00Z",
    });

    render(<MingleDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Curated Soho Cocktails")).toBeInTheDocument();
    });

    expect(screen.getAllByText(/mingler Curates/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Soho \(Sign in for exact venue\)/i)).toBeInTheDocument();
    expect(minglesApi.getMingleAttendees).not.toHaveBeenCalled();
  });
});
