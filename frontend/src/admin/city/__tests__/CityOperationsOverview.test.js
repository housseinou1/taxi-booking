import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("../cityManagementApi", () => ({
  fetchCityOperations: jest.fn(),
}));

import { fetchCityOperations } from "../cityManagementApi";
import CityOperationsOverview from "../CityOperationsOverview";

const cities = [
  "Aioun", "Akjoujt", "Aleg", "Atar", "Kaédi", "Kiffa", "Néma",
  "Nouadhibou", "Nouakchott", "Rosso", "Sélibaby", "Tidjikja", "Zouérat",
].map((name, index) => ({
  city_id: index + 1,
  name,
  region: name,
  drivers: { total: 1, approved: 1, pending: 0, online: 1, earnings_mru: "10.00" },
  riders: { total: 2, verified: 2, payments_mru: "20.00" },
  couriers: {
    total: 1,
    online: 0,
    earnings_mru: "8.00",
    commission_mru: "2.00",
    methods: { walking: 0, bicycle: 0, motorcycle: 1, car: 0 },
  },
  ambassadors: {
    ambassadors: 1,
    validated: 1,
    rewards_earned_mru: "0.00",
    outstanding_liability_mru: "0.00",
  },
  revenue_mru: "20.00",
  platform_commission_mru: "6.00",
}));

test("national overview lists every approved city and keeps unassigned separate", async () => {
  fetchCityOperations.mockResolvedValue({
    data: {
      national: {
        drivers: 13,
        riders: 26,
        couriers: 13,
        online_drivers: 13,
        approved_drivers: 13,
        pending_drivers: 0,
        completed_rides: 4,
        completed_deliveries: 2,
        revenue_mru: "260.00",
        platform_commission_mru: "78.00",
      },
      cities,
      unassigned: { drivers: 3, riders: 1 },
    },
  });

  render(<CityOperationsOverview />);

  expect(await screen.findByText("National overview")).toBeTruthy();
  expect(screen.getByText("All cities")).toBeTruthy();
  expect(screen.getAllByText("Nouakchott").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Zouérat").length).toBeGreaterThan(0);
  expect(screen.getByText("Unassigned")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Nouakchott/i })).toBeTruthy();
  expect(screen.getAllByText("Pending 0")).toHaveLength(13);
});
