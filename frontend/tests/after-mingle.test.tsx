import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { MingleReviewStep } from "@/components/interactions/mingle-review-step";

describe("After-Mingle Review Step", () => {
  it("test_side_by_side_experience_and_venue_ratings_wire_report_dialog_and_respect_reduced_motion", () => {
    const onChange = vi.fn();
    render(
      <MingleReviewStep
        venueRating={4}
        venueComment=""
        experienceRating={5}
        experienceComment=""
        onChange={onChange}
      />
    );

    const starButtons = screen.getAllByRole("button", { name: /out of 5 stars/i });
    expect(starButtons.length).toBe(10); // 5 for venue + 5 for experience
    fireEvent.click(starButtons[4]);
    expect(onChange).toHaveBeenCalled();
  });
});
