import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "../../i18n";
import DriverDashboardContent from "./DriverDashboardContent";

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
    driver_level: "silver",
    is_approved: true,
    driver_photo: null,
  },
  isOnline: false,
  toggleLoading: false,
  toggleError: "",
  documentsBlockOnline: false,
  documentsAlert: false,
  documentsAlertLevel: null,
  todayTripsCount: 4,
  todayEarnings: 1250.5,
  acceptanceRate: 87,
  missedRides: 1,
  driverPerformance: { average_rating: 4.7, completion_rate: 92, online_hours_today: 2.5 },
  earningsByPeriod: { today: 1250.5, week: 8900 },
  recentRides: [
    {
      id: "r1",
      status: "completed",
      destination: "Teyarett",
      fare: 320,
      completed_at: "2026-07-26T14:30:00Z",
    },
    {
      id: "r2",
      status: "completed",
      destination: "Sebkha",
      fare: 150,
      completed_at: "2026-07-25T09:15:00Z",
    },
  ],
  onToggleAvailability: jest.fn(),
  onOpenMenu: jest.fn(),
  onRecenter: jest.fn(),
};

describe("DriverDashboardContent", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows loading state while loading", () => {
    render(<DriverDashboardContent {...baseProps} loading />);
    expect(screen.getByText("Loading dashboard")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("shows error retry state when error is provided", () => {
    const onRetry = jest.fn();
    render(<DriverDashboardContent {...baseProps} error="Network error" onRetry={onRetry} />);
    expect(screen.getByText("Unable to load dashboard")).toBeInTheDocument();
    expect(screen.getByText("Network error")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders a hamburger menu button on the left and a notification bell on the right", () => {
    render(<DriverDashboardContent {...baseProps} />);
    expect(screen.getByRole("button", { name: "Open menu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /open notifications/i })).toBeInTheDocument();
    // The settings gear is no longer in the top bar — it lives inside the drawer.
    expect(screen.queryByRole("button", { name: /settings/i })).not.toBeInTheDocument();
  });

  it("shows the daily earnings in MRU at the top, offline and online", () => {
    const { container, rerender } = render(<DriverDashboardContent {...baseProps} />);
    const card = container.querySelector(".driver-dashboard-content__earnings");
    expect(card).toHaveTextContent("1,250.50 MRU");
    expect(card).toHaveTextContent("Daily earnings");
    expect(container.querySelector(".driver-dashboard-content__top")).toContainElement(card);

    rerender(<DriverDashboardContent {...baseProps} isOnline todayEarnings={0} />);
    expect(container.querySelector(".driver-dashboard-content__earnings")).toHaveTextContent("0.00 MRU");
  });

  it("OFFLINE: gray OFFLINE indicator and a single large Go Online button in the bottom dock", () => {
    const { container } = render(<DriverDashboardContent {...baseProps} isOnline={false} />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("OFFLINE");
    expect(status.classList.contains("is-offline")).toBe(true);
    const buttons = screen.getAllByRole("button", { name: /go online/i });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "false");
    expect(container.querySelector(".driver-dashboard-content__dock")).toContainElement(buttons[0]);
  });

  it("ONLINE: no bottom panel, no Go Online / Go Offline / Cancel buttons, green indicator", () => {
    const { container } = render(<DriverDashboardContent {...baseProps} isOnline />);
    expect(container.querySelector(".driver-dashboard-content__dock")).toBeNull();
    expect(container.querySelector(".driver-go-online")).toBeNull();
    expect(screen.queryByRole("button", { name: /go online/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /go offline/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /cancel|annuler/i })).not.toBeInTheDocument();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("ONLINE");
    expect(status.classList.contains("is-online")).toBe(true);
  });

  it("the ONLINE indicator is not interactive: going offline is only possible from the menu", () => {
    render(<DriverDashboardContent {...baseProps} isOnline />);
    fireEvent.click(screen.getByRole("status"));
    expect(baseProps.onToggleAvailability).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("calls onToggleAvailability when the Go Online button is clicked", () => {
    render(<DriverDashboardContent {...baseProps} isOnline={false} />);
    fireEvent.click(screen.getByRole("button", { name: /go online/i }));
    expect(baseProps.onToggleAvailability).toHaveBeenCalledTimes(1);
  });

  it("offers a GPS recenter control online and offline", () => {
    const { rerender } = render(<DriverDashboardContent {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /center on my location/i }));
    rerender(<DriverDashboardContent {...baseProps} isOnline />);
    fireEvent.click(screen.getByRole("button", { name: /center on my location/i }));
    expect(baseProps.onRecenter).toHaveBeenCalledTimes(2);
  });

  it("transitions offline -> online when the server confirms availability", () => {
    const { container, rerender } = render(
      <DriverDashboardContent {...baseProps} isOnline={false} />
    );
    expect(container.querySelector(".driver-dashboard-content__online-pill.is-offline")).toBeInTheDocument();

    rerender(<DriverDashboardContent {...baseProps} isOnline />);
    expect(container.querySelector(".driver-dashboard-content__online-pill.is-offline")).toBeNull();
    expect(container.querySelector(".driver-dashboard-content__online-pill.is-online")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /go offline/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /go online/i })).not.toBeInTheDocument();
  });

  it("transitions online -> offline when the server reports the driver unavailable", () => {
    const { container, rerender } = render(<DriverDashboardContent {...baseProps} isOnline />);
    expect(container.querySelector(".driver-dashboard-content__online-pill")).toBeInTheDocument();

    rerender(<DriverDashboardContent {...baseProps} isOnline={false} />);
    expect(container.querySelector(".driver-dashboard-content__online-pill.is-offline")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /go online/i })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows ONLINE pill after remount only when the server state says online (restart)", () => {
    const { unmount } = render(<DriverDashboardContent {...baseProps} isOnline />);
    unmount();
    const offline = render(<DriverDashboardContent {...baseProps} isOnline={false} />);
    expect(offline.container.querySelector(".driver-dashboard-content__online-pill.is-offline")).toBeInTheDocument();
    offline.unmount();
    const online = render(<DriverDashboardContent {...baseProps} isOnline />);
    expect(online.container.querySelector(".driver-dashboard-content__online-pill.is-online")).toBeInTheDocument();
  });

  it("disables the button and shows connecting state while the backend toggle is in flight", () => {
    render(<DriverDashboardContent {...baseProps} toggleLoading />);
    const btn = screen.getByRole("button", { name: /connecting/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent(/connecting/i);
  });

  it("shows the Upload documents action instead of the button when documents block going online", () => {
    render(<DriverDashboardContent {...baseProps} documentsBlockOnline />);
    expect(screen.queryByRole("button", { name: /go online/i })).toBeNull();
    expect(screen.getByRole("button", { name: /upload documents/i })).toBeInTheDocument();
  });

  it("surfaces the backend toggle error when a request is rejected", () => {
    render(<DriverDashboardContent {...baseProps} toggleError="Availability update rejected" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Availability update rejected");
  });

  it("shows a document alert with a documents action", () => {
    render(
      <DriverDashboardContent
        {...baseProps}
        documentsAlert
        documentsAlertLevel="danger"
      />
    );
    expect(screen.getByText(/expired or rejected/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /review documents/i })).toBeInTheDocument();
  });
});
