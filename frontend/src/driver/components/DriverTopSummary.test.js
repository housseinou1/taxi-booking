import React from "react";
import { render, screen } from "@testing-library/react";
import "../../i18n";
import DriverTopSummary from "./DriverTopSummary";
import DriverDashboardContent from "../dashboard/DriverDashboardContent";

jest.mock("../../navigation/inAppNavigation", () => ({
  navigateInApp: jest.fn(),
}));

jest.mock("../../components/NotificationCenter", () => {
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
  onToggleAvailability: jest.fn(),
  onOpenMenu: jest.fn(),
};

describe("DriverTopSummary", () => {
  it("renders the compact earnings card: earnings (MRU) and trips — no rating/acceptance", () => {
    render(
      <DriverTopSummary
        todayEarnings={1240}
        tripsToday={8}
        statusOnline
      />
    );
    const card = screen.getByRole("region", { name: /performance/i });
    expect(card).toHaveClass("driver-top-summary", "is-online");
    expect(card).toHaveTextContent("1,240");
    expect(card).toHaveTextContent("MRU");
    expect(card).toHaveTextContent("8");
    expect(card).not.toHaveTextContent("★");
    expect(card).not.toHaveTextContent("%");
  });

  it("falls back to zero values without crashing", () => {
    render(<DriverTopSummary />);
    const card = screen.getByRole("region", { name: /performance/i });
    expect(card).toHaveTextContent("0");
    expect(card).not.toHaveClass("is-online");
  });
});

describe("DriverTopSummary mounted on the dashboard", () => {
  it("is visible at the top while ONLINE", () => {
    const { container } = render(<DriverDashboardContent {...baseProps} />);
    expect(container.querySelector(".driver-top-summary")).toBeInTheDocument();
    expect(container.querySelector(".driver-top-summary.is-online")).toBeInTheDocument();
  });

  it("stays visible while OFFLINE", () => {
    const { container } = render(
      <DriverDashboardContent {...baseProps} isOnline={false} />
    );
    const strip = container.querySelector(".driver-top-summary");
    expect(strip).toBeInTheDocument();
    expect(strip).not.toHaveClass("is-online");
  });

  it("is hidden during an active trip and restored after", () => {
    const { container, rerender } = render(
      <DriverDashboardContent {...baseProps} tripActive />
    );
    expect(container.querySelector(".driver-top-summary")).not.toBeInTheDocument();
    rerender(<DriverDashboardContent {...baseProps} tripActive={false} />);
    expect(container.querySelector(".driver-top-summary")).toBeInTheDocument();
  });
});
