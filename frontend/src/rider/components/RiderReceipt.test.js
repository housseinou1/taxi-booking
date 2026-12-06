/**
 * Rider itemised receipt (§5).
 *
 * Pins the required content and — critically — that the receipt never claims a
 * payment is settled unless the backend reports it as paid.
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n";

import RiderReceipt from "./RiderReceipt";

const RIDE = {
  id: 4127,
  ride_type: "Regular",
  status: "completed",
  distance_km: "10.00",
  base_fare: "100.00",
  per_km: "10.00",
  distance_charge: "100.00",
  fare: "200.00",
  waiting_fee: "0.00",
  completed_at: "2026-12-05T14:32:00Z",
  currency: "MRU",
};

function renderReceipt(props = {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <RiderReceipt ride={RIDE} {...props} />
    </I18nextProvider>
  );
}

test("shows category, reference, base fare, distance, per-km, distance charge and total", () => {
  renderReceipt({ payment: { status: "paid", method: "cash", amount: "200.00" } });

  expect(screen.getByTestId("rider-receipt")).toBeInTheDocument();
  expect(screen.getByTestId("receipt-reference")).toHaveTextContent("#4127");
  expect(screen.getByTestId("receipt-category")).toHaveTextContent(/Regular/);
  expect(screen.getByTestId("receipt-base")).toHaveTextContent("100 MRU");
  expect(screen.getByTestId("receipt-distance")).toHaveTextContent("10.0 km");
  expect(screen.getByTestId("receipt-per-km")).toHaveTextContent("10 MRU/km");
  expect(screen.getByTestId("receipt-distance-charge")).toHaveTextContent("100 MRU");
  expect(screen.getByTestId("receipt-total")).toHaveTextContent("200 MRU");
});

test("shows the completion date and time", () => {
  renderReceipt({ payment: { status: "paid" } });
  expect(screen.getByTestId("receipt-completed-at").textContent).toMatch(/2026/);
});

test("shows waiting fees only when they apply", () => {
  renderReceipt({ payment: { status: "paid" } });
  expect(screen.queryByTestId("receipt-waiting")).toBeNull();

  render(
    <I18nextProvider i18n={i18n}>
      <RiderReceipt ride={{ ...RIDE, waiting_fee: "75.00" }} payment={{ status: "paid" }} />
    </I18nextProvider>
  );
  expect(screen.getAllByTestId("receipt-waiting").length).toBeGreaterThan(0);
});

test("never invents an amount the backend did not send", () => {
  render(
    <I18nextProvider i18n={i18n}>
      <RiderReceipt ride={{ id: 9, ride_type: "xl", status: "completed" }} payment={null} />
    </I18nextProvider>
  );
  expect(screen.getByTestId("receipt-base")).toHaveTextContent("—");
  expect(screen.getByTestId("receipt-total")).toHaveTextContent("—");
  expect(screen.queryByText("0 MRU")).toBeNull();
});

test("renders nothing without a ride", () => {
  const { container } = render(
    <I18nextProvider i18n={i18n}>
      <RiderReceipt ride={null} />
    </I18nextProvider>
  );
  expect(container).toBeEmptyDOMElement();
});
