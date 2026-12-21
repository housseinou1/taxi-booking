/**
 * Render-level verification of the completed YALA Delivery courier
 * modernization (post-Cursor). Mounts the real shell + sheet components.
 * Temporary — delete after verification.
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";

jest.mock("../DeliveryMapBackdrop", () => () => (
  <div data-testid="delivery-map-backdrop" />
));
jest.mock("../../components/NotificationCenter", () => () => (
  <div data-testid="notification-center" />
));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key, fallback) => (typeof fallback === "string" ? fallback : key),
    i18n: { language: "en" },
  }),
}));

import { DeliveryCourierShell } from "../DeliveryUberLayout";
import DeliveryCourierHomeSheet from "../components/DeliveryCourierHomeSheet";

const sheetProps = {
  deliveryMode: false,
  loading: false,
  tab: "requests",
  onTabChange: () => {},
  available: [],
  active: [],
  actionBusy: false,
  expiredDocAlerts: [],
  deliveryVehicleType: "motorcycle",
  vehicleSaving: false,
  modeLoading: false,
  onVehicleChange: () => {},
  onAccept: () => {},
  onDecline: () => {},
  showInlineRequests: true,
  todayEarnings: { count: 3, amount: "145.50" },
  courierStats: { rating: "4.7", acceptanceRate: 88.9 },
  onlineTimeLabel: "2h 15m",
  sheetState: "half",
  onSheetStateChange: () => {},
};

test("courier shell renders earnings topbar + bottom GO button + nav", () => {
  const { container } = render(
    <DeliveryCourierShell
      statusOnline={false}
      onToggleOnline={() => {}}
      todayEarnings={{ count: 3, amount: "145.50" }}
    >
      <div data-testid="child" />
    </DeliveryCourierShell>
  );
  const topbar = container.querySelector(".cce-topbar");
  expect(topbar).toBeTruthy();
  expect(topbar.textContent).toContain("Today's earnings");
  expect(topbar.textContent).toContain("145.50 MRU");
  expect(topbar.textContent).not.toContain("MRU MRU");

  const go = container.querySelector(".cce-go .cce-go__btn");
  expect(go).toBeTruthy();
  expect(go.textContent).toMatch(/GO ONLINE/i);

  expect(container.querySelector(".cce-nav")).toBeTruthy();
  expect(screen.getByTestId("delivery-map-backdrop")).toBeInTheDocument();
});

test("online home hides the large GO OFFLINE button", () => {
  const { container } = render(
    <DeliveryCourierShell
      statusOnline
      onToggleOnline={() => {}}
      todayEarnings={{ count: 1, amount: "20.00" }}
      sheetState="collapsed"
    >
      <div />
    </DeliveryCourierShell>
  );
  expect(container.querySelector(".cce-go")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("ONLINE");
  expect(screen.queryByRole("button", { name: "GO OFFLINE" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Expand operating panel" })).toBeInTheDocument();
});

test("expanded online panel reveals GO OFFLINE", () => {
  const onToggleOnline = jest.fn();
  render(
    <DeliveryCourierShell
      statusOnline
      onToggleOnline={onToggleOnline}
      todayEarnings={{ count: 1, amount: "20.00" }}
      sheetState="half"
    >
      <div>Today panel</div>
    </DeliveryCourierShell>
  );
  expect(screen.getByText("Today panel")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "GO OFFLINE" }));
  expect(onToggleOnline).toHaveBeenCalledTimes(1);
});

test("home sheet shows real courier stats, never hardcoded", () => {
  const { container } = render(<DeliveryCourierHomeSheet {...sheetProps} />);
  const text = container.textContent;
  expect(text).toContain("4.7");
  expect(text).toContain("88.9%");
  // hardcoded placeholders must be gone
  expect(text).not.toContain("AR 100%");
  expect(text).not.toContain("★ 5.0");
});

test("missing stats render neutral placeholders", () => {
  const { container } = render(
    <DeliveryCourierHomeSheet {...sheetProps} courierStats={{ rating: null, acceptanceRate: null }} />
  );
  expect(container.textContent).toContain("—");
});
