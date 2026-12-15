import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MingleCalendarView } from "@/components/mingles/mingle-calendar-view";
import { PhoneNumberInput, composeE164Phone, splitE164Phone } from "@/components/ui/phone-number-input";
import { computeDefaultCommitmentDeadline } from "@/components/admin/operator/mingle-editor-drawer";
import { Mingle } from "@/types/mingle";

const SAMPLE_MINGLES: Mingle[] = [
  {
    id: "mingle-1",
    title: "Pottery & Aperitivo in Battersea",
    description: "Hands-on ceramics night.",
    experience_type: "cultural",
    experience_type_display: "Arts & Culture",
    event_date: "2026-12-20",
    start_time: "19:00:00",
    duration_minutes: 120,
    approximate_area: "Battersea Power Station",
    ticket_price: "32.00",
    capacity: 10,
    age_min: 25,
    age_max: 45,
    status: "published",
    spots_remaining: 4,
    is_sold_out: false,
    confirmed_attendees_count: 6,
    created_at: "2026-12-01T10:00:00Z",
  },
];

describe("Dec 11 Meeting & Client Email Enhancements", () => {
  it("renders MingleCalendarView with scheduled date, month toggle, and mingle card", () => {
    render(<MingleCalendarView mingles={SAMPLE_MINGLES} isVisitor={false} />);

    expect(screen.getByTestId("mingle-calendar-view")).toBeInTheDocument();
    expect(screen.getByText("Pottery & Aperitivo in Battersea")).toBeInTheDocument();
    expect(screen.getByText(/1 mingle scheduled/i)).toBeInTheDocument();

    // Expand month view
    fireEvent.click(screen.getByRole("button", { name: /Month view/i }));
    expect(screen.getByText(/Coral dots show dates with Mingles/i)).toBeInTheDocument();
  });

  it("composes and splits international E.164 phone numbers cleanly", () => {
    expect(composeE164Phone("+44", "07700 900123")).toBe("+447700900123");
    expect(composeE164Phone("+33", "06 12 34 56 78")).toBe("+33612345678");
    expect(splitE164Phone("+353871234567")).toEqual({
      dialCode: "+353",
      nationalNumber: "871234567",
    });

    const handleChange = vi.fn();
    render(<PhoneNumberInput value="+447700900123" onChange={handleChange} />);
    const select = screen.getByLabelText("Country calling code");
    fireEvent.change(select, { target: { value: "+1" } });
    expect(handleChange).toHaveBeenCalledWith("+17700900123");
  });

  it("auto-computes Venue Commitment Deadline 2 days prior at 18:00", () => {
    expect(computeDefaultCommitmentDeadline("2026-02-18")).toBe("2026-02-16T18:00");
    expect(computeDefaultCommitmentDeadline("2026-03-01")).toBe("2026-02-27T18:00");
    expect(computeDefaultCommitmentDeadline("")).toBe("");
  });
});
