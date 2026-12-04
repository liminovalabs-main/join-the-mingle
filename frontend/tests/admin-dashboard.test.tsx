import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { OverviewTab } from "@/components/admin/dashboard/overview-tab";
import { FinancialPnlTab } from "@/components/admin/dashboard/financial-pnl-tab";
import { OperatorControlsPanel } from "@/components/admin/dashboard/operator-controls-panel";

describe("Admin Dashboard Operator & Analytics Components", () => {
  it("test_admin_renders_curates_toggle_targeted_sms_moderation_referrals_and_analytics_tabs", () => {
    render(
      <div>
        <OverviewTab
          overview={{
            active_members: 42,
            verified_members: 30,
            completed_mingles: 5,
            presumed_attendees: 50,
            average_group_size: 10,
            financials: {
              gross_ticket_value: "2000.00",
              fee_revenue: "100.00",
              referral_discount_cost: "20.00",
              venue_commission: "200.00",
              venue_payout_owed: "1800.00",
              platform_gross_revenue: "280.00",
              stripe_fees: "40.00",
              output_vat: "46.67",
              net_contribution: "193.33",
            },
            referrals: {
              issued_count: 10,
              available_count: 4,
              reserved_count: 1,
              redeemed_count: 3,
              expired_count: 2,
              expiring_30d_count: 1,
              expiring_7d_count: 0,
              realised_discount_cost: "20.00",
            },
          }}
        />
        <FinancialPnlTab
          financials={{
            gross_ticket_value: "2000.00",
            fee_revenue: "100.00",
            referral_discount_cost: "20.00",
            venue_commission: "200.00",
            venue_payout_owed: "1800.00",
            platform_gross_revenue: "280.00",
            stripe_fees: "40.00",
            output_vat: "46.67",
            net_contribution: "193.33",
          }}
        />
        <OperatorControlsPanel
          mingles={[]}
          users={[]}
          identityReviews={[]}
          onRefresh={vi.fn()}
        />
      </div>
    );

    expect(screen.getByText(/Presumed attendees/i)).toBeInTheDocument();
    expect(screen.getByText(/Average group size/i)).toBeInTheDocument();
    expect(screen.getByText(/Referral Discount Cost \(mingler-funded\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Targeted Mingle SMS Broadcast/i)).toBeInTheDocument();
    expect(screen.getByText(/Member Moderation/i)).toBeInTheDocument();
  });
});
