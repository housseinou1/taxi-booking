// Dumps the real DriverDashboardContent markup (with the new top strip)
// for review screenshots — online, offline and active-trip states.
import React from "react";
import { render } from "@testing-library/react";
import fs from "fs";
import path from "path";
import i18n from "../../../i18n";
import DriverDashboardContent from "../DriverDashboardContent";

const OUT = path.join(__dirname, "../../../../../release/driver-earnings-top");

jest.mock("../../../navigation/inAppNavigation", () => ({
  navigateInApp: jest.fn(),
}));

jest.mock("../../../components/NotificationCenter", () => {
  const React = require("react");
  return function MockNotificationCenter({ onUnreadCountChange }) {
    React.useEffect(() => {
      onUnreadCountChange?.(0);
    }, [onUnreadCountChange]);
    return null;
  };
});

const baseProps = {
  driverProfile: {
    user: { first_name: "Amadou", last_name: "Diallo" },
    is_approved: true,
    driver_photo: null,
  },
  isOnline: true,
  todayTripsCount: 8,
  todayEarnings: 1240,
  acceptanceRate: 92,
  driverPerformance: { average_rating: 4.9 },
  earningsByPeriod: { today: 1240, week: 6120 },
  recentRides: [],
  onToggleAvailability: jest.fn(),
  onOpenMenu: jest.fn(),
};

function dump(name, container) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), container.innerHTML, "utf8");
}

describe("driver top summary dashboard captures", () => {
  it("captures the ONLINE home with the earnings strip", () => {
    const { container } = render(<DriverDashboardContent {...baseProps} />);
    expect(container.innerHTML).toContain("driver-top-summary");
    dump("driver-home-online.html", container);
  });

  it("captures the OFFLINE home with the earnings strip", () => {
    const { container } = render(
      <DriverDashboardContent {...baseProps} isOnline={false} />
    );
    expect(container.innerHTML).toContain("driver-top-summary");
    dump("driver-home-offline.html", container);
  });

  it("captures the strip in Arabic (RTL labels)", async () => {
    await i18n.changeLanguage("ar");
    const { container } = render(<DriverDashboardContent {...baseProps} />);
    expect(container.innerHTML).toContain("driver-top-summary");
    dump("driver-home-ar.html", container);
    await i18n.changeLanguage("en");
  });

  it("captures an ACTIVE TRIP with the strip hidden", () => {
    const { container } = render(
      <DriverDashboardContent {...baseProps} tripActive />
    );
    expect(container.innerHTML).not.toContain("driver-top-summary");
    dump("driver-home-trip.html", container);
  });
});
