/**
 * Render-level verification of the completed YALA Delivery courier
 * modernization (post-Cursor). Mounts the real shell + sheet components.
 * Temporary — delete after verification.
 */
import React from "react";
import { render } from "@testing-library/react";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key, fallback) => (typeof fallback === "string" ? fallback : key),
    i18n: { language: "en" },
  }),
}));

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
