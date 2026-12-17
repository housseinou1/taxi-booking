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

test("city performance lists every city, the national total and unassigned accounts", async () => {
  fetchCityOperations.mockImplementation(async (params) => {
    if (params?.report === "performance") {
      return {
        data: {
          period_label: "All time",
          attribution: "Each transaction is attributed to one city.",
          commission_policy: { taxi: "70% driver / 30% YALA Technologies", delivery: "80% courier / 20% YALA Technologies" },
          rows: cities.map((city) => ({
            city_id: city.city_id,
            name: city.name,
            drivers: 1,
            riders: 2,
            couriers: 1,
            online_drivers: 1,
            online_couriers: 0,
            new_registrations: 0,
            completed_rides: 1,
            completed_deliveries: 0,
            service_revenue_mru: "20.00",
            driver_earnings_mru: "14.00",
            courier_earnings_mru: "0.00",
            yala_commission_mru: "6.00",
            ambassador_rewards_mru: "0.00",
            finance: { taxi_revenue_mru: "20.00", net_earnings_mru: null, recorded_result_mru: "6.00", refunds_mru: "0.00", processing_expenses_mru: null, other_expenses_mru: null, taxi_commission_mru: "6.00", driver_earnings_mru: "14.00", delivery_revenue_mru: "0.00", courier_earnings_mru: "0.00", delivery_commission_mru: "0.00", ambassador_rewards_mru: "0.00", net_note: "Net profit is withheld." },
          })),
          unassigned: {
            drivers: 3, riders: 1, couriers: 0, online_drivers: 0, online_couriers: 0,
            completed_rides: 0, completed_deliveries: 0, service_revenue_mru: "0.00",
            driver_earnings_mru: "0.00", courier_earnings_mru: "0.00", yala_commission_mru: "0.00",
            ambassador_rewards_mru: "0.00",
          },
          national: {
            drivers: 16, riders: 27, couriers: 13, online_drivers: 13, online_couriers: 0,
            completed_rides: 13, completed_deliveries: 0, service_revenue_mru: "260.00",
            driver_earnings_mru: "182.00", courier_earnings_mru: "0.00", yala_commission_mru: "78.00",
            ambassador_rewards_mru: "0.00",
          },
        },
      };
    }
    return {
      data: {
        national: {
          drivers: 13, riders: 26, couriers: 13, online_drivers: 13, approved_drivers: 13,
          pending_drivers: 0, completed_rides: 4, completed_deliveries: 2,
          revenue_mru: "260.00", platform_commission_mru: "78.00",
        },
        cities,
        unassigned: { drivers: 3, riders: 1 },
      },
    };
  });

  render(<CityOperationsOverview />);
  expect(await screen.findByRole("columnheader", { name: "YALA earnings" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Completed rides" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Completed deliveries" })).toBeTruthy();
  expect(screen.getAllByRole("cell", { name: "National total" }).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("cell", { name: "Unassigned" }).length).toBeGreaterThan(0);
});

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
  expect(screen.getAllByText("Toulel").length).toBeGreaterThan(0);
  expect(screen.getByText("Gorgol · Village")).toBeTruthy();
  expect(screen.getAllByText("Pending 0")).toHaveLength(14);
});
