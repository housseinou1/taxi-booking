/**
 * Trip statistics and monthly rewards moved off the map-first Driver home screen.
 * They stay reachable from the Earnings page ("Performance & rewards") and the main menu.
 */
import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n";

jest.mock("../../auth/authenticatedApi", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

import authenticatedApi from "../../auth/authenticatedApi";
import DriverPerformanceRewards from "./DriverPerformanceRewards";
import HamburgerMenu from "./HamburgerMenu";

const STATS = {
  acceptance_rate: 87,
  completion_rate: 92,
  cancellation_rate: 3,
  average_rating: 4.7,
  rides_today: 4,
  online_hours_today: 2,
};

const REWARD = {
  enabled: true,
  eligible: true,
  completed_trips: 30,
  target_trips: 75,
  remaining_trips: 45,
  reward_amount: 2000,
  currency: "MRU",
  progress_percent: 40,
};

function mockApi({ stats = STATS, earnings = { today_earnings: 1000 }, reward = REWARD } = {}) {
  authenticatedApi.get.mockImplementation((url) => {
    if (url.includes("/drivers/me/stats/")) return stats ? Promise.resolve({ data: stats }) : Promise.reject(new Error("x"));
    if (url.includes("/rides/driver/earnings/")) return Promise.resolve({ data: earnings });
    if (url.includes("monthly-reward")) return reward ? Promise.resolve({ data: reward }) : Promise.reject(new Error("x"));
    return Promise.reject(new Error("unexpected " + url));
  });
}

const renderSection = (props = {}) =>
  render(
    <I18nextProvider i18n={i18n}>
      <DriverPerformanceRewards {...props} />
    </I18nextProvider>
  );

describe("Performance & rewards", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
  });

  it("shows trip statistics and the monthly reward", async () => {
    mockApi();
    renderSection();
    expect(await screen.findByText("Your performance")).toBeInTheDocument();
    expect(screen.getByText("Trips today")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("Acceptance")).toBeInTheDocument();
    expect(screen.getByText("Completion")).toBeInTheDocument();
    await waitFor(() => expect(document.body.textContent).toMatch(/75/));
    expect(document.body.textContent).toMatch(/2[\s,. ]?000/);
  });

  it("never breaks the page when every request fails", async () => {
    mockApi({ stats: null, reward: null });
    renderSection();
    await waitFor(() => expect(authenticatedApi.get).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: /performance & rewards/i })).toBeInTheDocument();
    expect(screen.queryByText("Your performance")).not.toBeInTheDocument();
  });

  it("scrolls into view when opened from the menu", async () => {
    mockApi();
    renderSection({ focus: true });
    await waitFor(() => expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled());
  });
});

describe("Driver main menu keeps access to removed home features", () => {
  it("has a Performance & rewards entry that opens the earnings page section", () => {
    const onNavigate = jest.fn();
    render(
      <HamburgerMenu
        isOpen
        onClose={jest.fn()}
        onNavigate={onNavigate}
        onLogout={jest.fn()}
        onGoOffline={jest.fn()}
        driverProfile={{ first_name: "A", last_name: "B", is_online: true }}
      />
    );
    fireEvent.click(screen.getByText("Performance & rewards"));
    expect(onNavigate).toHaveBeenCalledWith("/driver/earnings?view=performance");
    // the other former quick actions are still there
    [/earnings/i, /wallet/i, /history/i, /documents/i, /support/i].forEach((label) =>
      expect(screen.getAllByText(label).length).toBeGreaterThan(0)
    );
  });
});
