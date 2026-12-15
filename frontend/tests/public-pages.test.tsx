import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import AboutPage from "@/app/about/page";
import HowItWorksPage from "@/app/how-it-works/page";
import { FaqAccordion } from "@/components/howitworks/faq-accordion";
import { DictionaryEntry } from "@/components/brand/dictionary-entry";
import { CategoryPills } from "@/components/home/category-pills";
import { VenuePartnerCta } from "@/components/home/venue-partner-cta";

// Mock next/image
vi.mock("next/image", () => ({
  default: (props: any) => {
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...props} alt={props.alt || ""} />;
  },
}));

// Mock next/link
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe("Public Pages & Brand Surfaces (Base44 Fidelity)", () => {
  describe("About Us Page (/about)", () => {
    it("renders the lifestyle header with the core connection statement", () => {
      render(<AboutPage />);
      expect(
        screen.getByText(/Real London experiences, designed for genuine conversation/i)
      ).toBeInTheDocument();
    });

    it("renders the Why It Matters section with Global Flourishing Study citation", () => {
      render(<AboutPage />);
      expect(screen.getByText(/Why it Matters/i)).toBeInTheDocument();
      expect(screen.getByText(/Global Flourishing Study/i)).toBeInTheDocument();
      expect(screen.getByText(/200,000 people across 22 countries/i)).toBeInTheDocument();
    });

    it("renders connection metrics with Happier, Healthier, Fulfilled, Resilient and Our Belief", () => {
      render(<AboutPage />);
      expect(screen.getByText("Happier")).toBeInTheDocument();
      expect(screen.getByText("Healthier")).toBeInTheDocument();
      expect(screen.getByText("More Fulfilled")).toBeInTheDocument();
      expect(screen.getByText("More Resilient")).toBeInTheDocument();
      expect(screen.getByText("Our Belief")).toBeInTheDocument();
      expect(
        screen.getByText(/Better things happen when we do them together/i)
      ).toBeInTheDocument();
    });

    it("renders Who We Are with the founders' story and signatures for Meriam and Karim", () => {
      render(<AboutPage />);
      expect(screen.getByText(/Built by people who like people/i)).toBeInTheDocument();
      expect(screen.getByText(/We’ve been good friends since we were 15/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Meriam & Karim/i).length).toBeGreaterThanOrEqual(1);
    });

    it("renders the founder editorial card", () => {
      render(<AboutPage />);
      expect(screen.getByText(/Founders of mingler/i)).toBeInTheDocument();
    });

    it("renders the primary CTA button leading to /browse", () => {
      render(<AboutPage />);
      const browseLink = screen.getByRole("link", { name: /Find your mingle/i });
      expect(browseLink).toBeInTheDocument();
      expect(browseLink).toHaveAttribute("href", "/browse");
    });
  });

  describe("How It Works Page (/how-it-works)", () => {
    it("renders the hero headline and four-step visual preview banner", () => {
      render(<HowItWorksPage />);
      expect(screen.getByText(/Real people\. Great rooms/i)).toBeInTheDocument();
      expect(screen.queryByText(/Zero awkwardness\./i)).not.toBeInTheDocument();
      expect(
        screen.getAllByText(/Most of our mingles are hosted by a member of the mingler team/i).length
      ).toBeGreaterThanOrEqual(1);
      const step1Img = screen.getAllByAltText(/Step 1: Join in seconds/i)[0];
      expect(step1Img).toBeInTheDocument();
    });

    it("renders all four steps with titles and descriptions", () => {
      render(<HowItWorksPage />);
      expect(screen.getByText("Step 1")).toBeInTheDocument();
      expect(screen.getAllByText(/Join in seconds/i).length).toBeGreaterThanOrEqual(1);

      expect(screen.getByText("Step 2")).toBeInTheDocument();
      expect(screen.getAllByText(/Find your mingle/i).length).toBeGreaterThanOrEqual(1);

      expect(screen.getByText("Step 3")).toBeInTheDocument();
      expect(screen.getAllByText(/Show up (and|&) mingle/i).length).toBeGreaterThanOrEqual(1);

      expect(screen.getByText("Step 4")).toBeInTheDocument();
      expect(screen.getAllByText(/Mingle again/i).length).toBeGreaterThanOrEqual(1);
    });

    it("renders the mingler standard section covering safety and privacy", () => {
      render(<HowItWorksPage />);
      expect(screen.getByText(/The mingler standard/i)).toBeInTheDocument();
      expect(screen.getByText(/Vetted London Venues/i)).toBeInTheDocument();
      expect(screen.getByText(/Privacy & Data Protection/i)).toBeInTheDocument();
      expect(screen.getByText(/100% Refund Safeguard/i)).toBeInTheDocument();
    });

    it("renders the FAQ section and accordion items", () => {
      render(<HowItWorksPage />);
      expect(screen.getByText("Frequently Asked Questions")).toBeInTheDocument();
      expect(screen.getByText(/Can I come on my own\?/i)).toBeInTheDocument();
      expect(screen.getByText(/How does connecting after a mingle work\?/i)).toBeInTheDocument();
    });
  });

  describe("FaqAccordion Component", () => {
    it("allows toggling answers open and closed", () => {
      render(<FaqAccordion />);
      // First question is open by default
      expect(
        screen.getByText(/Over 70% of minglers attend solo/i)
      ).toBeInTheDocument();

      // Click on second question
      const matchingBtn = screen.getByRole("button", {
        name: /How does connecting after a mingle work\?/i,
      });
      fireEvent.click(matchingBtn);

      expect(
        screen.getByText(/Once it's mutual, you're connected so you can mingle again/i)
      ).toBeInTheDocument();
    });
  });

  describe("Brand & Homepage Polish Components", () => {
    it("renders DictionaryEntry with editorial phonetic definition", () => {
      render(<DictionaryEntry />);
      expect(screen.getByText("/ˈmɪŋ.ɡlər/")).toBeInTheDocument();
      expect(screen.getByText("noun")).toBeInTheDocument();
      expect(
        screen.getByText(/A person who thrives on real conversations in real rooms/i)
      ).toBeInTheDocument();
    });

    it("renders CategoryPills and triggers selection callback", () => {
      const handleSelect = vi.fn();
      render(
        <CategoryPills
          selectedCategory="all"
          onSelectCategory={handleSelect}
        />
      );

      expect(screen.getByText("All Experiences")).toBeInTheDocument();
      expect(screen.getByText("Dinner Parties")).toBeInTheDocument();
      expect(screen.getByText("Cocktail Evenings")).toBeInTheDocument();

      fireEvent.click(screen.getByText("Cocktail Evenings"));
      expect(handleSelect).toHaveBeenCalledWith("cocktails");
    });

    it("renders VenuePartnerCta with link to /partner", () => {
      render(<VenuePartnerCta />);
      expect(
        screen.getByText(/Host Mingler Experiences at Your Venue/i)
      ).toBeInTheDocument();

      const partnerLink = screen.getByRole("link", {
        name: /Partner With Us/i,
      });
      expect(partnerLink).toBeInTheDocument();
      expect(partnerLink).toHaveAttribute("href", "/partner");
    });
  });
});
