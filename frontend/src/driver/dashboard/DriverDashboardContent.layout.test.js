import React from "react";
import { render, screen } from "@testing-library/react";
import fs from "fs";
import path from "path";
import DriverDashboardContent from "./DriverDashboardContent";

/**
 * Regression checks for the collapsed bottom-sheet layout:
 * the Go Online hero button must remain fully visible above the
 * device safe-area inset on all supported screen sizes.
 */

const css = fs.readFileSync(
  path.join(__dirname, "DriverDashboardContent.css"),
  "utf8"
);

jest.mock("../../navigation/inAppNavigation", () => ({
  navigateInApp: jest.fn(),
}));

const baseProps = {
  driverProfile: {
    user: { first_name: "Amadou", last_name: "Diallo" },
    driver_level: "silver",
    is_approved: true,
    driver_photo: null,
  },
  isOnline: true,
  toggleLoading: false,
  toggleError: "",
  documentsBlockOnline: false,
  documentsAlert: false,
  documentsAlertLevel: null,
  todayTripsCount: 4,
  todayEarnings: 1250.5,
  acceptanceRate: 87,
  missedRides: 1,
  driverPerformance: {
    average_rating: 4.7,
    completion_rate: 92,
    online_hours_today: 2.5,
  },
  earningsByPeriod: { today: 1250.5, week: 8900 },
  recentRides: [],
  onToggleAvailability: jest.fn(),
  onOpenMenu: jest.fn(),
};

describe("collapsed bottom sheet safe-area layout", () => {
  it("reserves bottom padding for the device safe-area inset", () => {
    expect(css).toMatch(
      /\.driver-dashboard-content__bottom-sheet\s*{[^}]*padding-bottom:\s*env\(safe-area-inset-bottom/
    );
  });

  it("sizes every collapsed-sheet breakpoint to its content plus the safe-area inset", () => {
    const collapsedHeights = [
      ...css.matchAll(
        /\.driver-dashboard-content__bottom-sheet\s*{[^}]*?height:\s*calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\)/g
      ),
    ].map((m) => Number(m[1]));
    // Grip (~28px) + status row + KPIs + 72px hero button + gaps must fit.
    expect(collapsedHeights.length).toBeGreaterThanOrEqual(6);
    for (const h of collapsedHeights) {
      expect(h).toBeGreaterThanOrEqual(240);
    }
  });

  it("renders the online toggle inside the collapsed bottom sheet", () => {
    render(<DriverDashboardContent {...baseProps} />);
    const sheet = document.querySelector(
      ".driver-dashboard-content__bottom-sheet"
    );
    const button = screen.getByRole("button", { name: /go offline/i });
    expect(sheet).toContainElement(button);
    expect(sheet).not.toHaveClass("is-expanded");
  });

  it("keeps the toggle inside the CTA wrapper with margins", () => {
    const { container } = render(<DriverDashboardContent {...baseProps} />);
    const cta = container.querySelector(
      ".driver-dashboard-content__online-cta"
    );
    const button = screen.getByRole("button", { name: /go offline/i });
    expect(cta).toContainElement(button);
    expect(css).toMatch(
      /\.driver-dashboard-content__online-cta\s*{[^}]*max-width/
    );
  });
});
