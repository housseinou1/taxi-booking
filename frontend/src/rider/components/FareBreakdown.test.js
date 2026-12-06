/**
 * Rider fare breakdown (CEO directive §2, pre-booking transparency).
 *
 * The component must explain the backend estimate — category, base fare,
 * distance, per-km rate, distance charge, extra fees, total — and must never
 * invent a price when the backend did not quote one.
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n";

import FareBreakdown from "./FareBreakdown";

const ESTIMATE = {
  ride_type: "regular",
  base_fare: "100.00",
  per_km: "10.00",
  billable_distance_km: "5.00",
  distance_charge: "50.00",
  estimated_fare: "150.00",
  currency: "MRU",
};

function renderBreakdown(props = {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <FareBreakdown rideType="regular" estimate={ESTIMATE} {...props} />
    </I18nextProvider>
  );
}

test("itemises base fare, distance, per-km rate, distance charge and total", () => {
  renderBreakdown();

  expect(screen.getByTestId("fare-breakdown-category")).toHaveTextContent(/Regular/);
  expect(screen.getByTestId("fare-breakdown-base")).toHaveTextContent("100 MRU");
  expect(screen.getByTestId("fare-breakdown-distance")).toHaveTextContent("5.0 km");
  expect(screen.getByTestId("fare-breakdown-per-km")).toHaveTextContent("10 MRU/km");
  expect(screen.getByTestId("fare-breakdown-distance-charge")).toHaveTextContent("50 MRU");
  expect(screen.getByTestId("fare-breakdown-total")).toHaveTextContent("150 MRU");
});

test("adds applicable extra fees to the total", () => {
  renderBreakdown({ additionalFees: 75 });
  expect(screen.getByTestId("fare-breakdown-extras")).toHaveTextContent("75 MRU");
  expect(screen.getByTestId("fare-breakdown-total")).toHaveTextContent("225 MRU");
});

test("renders nothing when the backend provided no estimate", () => {
  const { container } = render(
    <I18nextProvider i18n={i18n}>
      <FareBreakdown rideType="regular" estimate={undefined} />
    </I18nextProvider>
  );
  expect(container).toBeEmptyDOMElement();
});

test("never invents a fare when the estimate failed", () => {
  const { container } = render(
    <I18nextProvider i18n={i18n}>
      <FareBreakdown rideType="regular" estimate={{ error: new Error("offline") }} />
    </I18nextProvider>
  );
  expect(container).toBeEmptyDOMElement();
  expect(container.textContent).not.toMatch(/0 MRU/);
});
