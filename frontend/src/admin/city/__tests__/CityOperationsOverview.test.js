import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (_key, opts) => opts?.defaultValue || _key,
    i18n: { language: "en" },
  }),
}));

jest.mock("../cityManagementApi", () => ({
  fetchCityOperations: jest.fn(),
}));

jest.mock("../../permissions/PermissionContext", () => ({
  useOptionalPermissions: () => ({
    permissions: { elevated: true, role: "ceo", national_city_access: true },
  }),
}));

import { fetchCityOperations } from "../cityManagementApi";
import CityOperationsOverview from "../CityOperationsOverview";

const cityNames = [
  "Nouakchott",
  "Nouadhibou",
  "Aïoun",
  "Akjoujt",
  "Aleg",
  "Atar",
  "Kaédi",
  "Kiffa",
  "Néma",
  "Rosso",
  "Sélibaby",
  "Tidjikja",
  "Toulel",
  "Zouérat",
];

const cities = cityNames.map((name, index) => ({
  city_id: index + 1,
  name,
}));

function performancePayload(rows = cities) {
  return {
    data: {
      period_label: "All time",
      rows: rows.map((city) => ({
        city_id: city.city_id,
        name: city.name,
        drivers: city.name === "Nouakchott" ? 10 : 1,
        riders: 2,
        couriers: 1,
        online_drivers: 1,
        online_couriers: 0,
        completed_rides: 1,
        completed_deliveries: 0,
        service_revenue_mru: city.name === "Nouakchott" ? "100.00" : "20.00",
        driver_earnings_mru: "14.00",
        courier_earnings_mru: "0.00",
        yala_commission_mru: "6.00",
        ambassador_rewards_mru: "0.00",
      })),
      unassigned: {
        drivers: 3,
        riders: 1,
        couriers: 0,
        service_revenue_mru: "0.00",
        yala_commission_mru: "0.00",
      },
      national: {
        drivers: 23,
        riders: 28,
        couriers: 14,
        online_drivers: 14,
        online_couriers: 0,
        completed_rides: 14,
        completed_deliveries: 0,
        service_revenue_mru: "360.00",
        driver_earnings_mru: "196.00",
        courier_earnings_mru: "0.00",
        yala_commission_mru: "84.00",
        ambassador_rewards_mru: "0.00",
      },
    },
  };
}

test("city performance dashboard uses dropdowns and summary cards without duplicate tables", async () => {
  fetchCityOperations.mockImplementation(async (params) => {
    if (params?.report === "performance") return performancePayload();
    return { data: { national: {}, cities, unassigned: { drivers: 3, riders: 1 } } };
  });

  render(<CityOperationsOverview />);

  expect(await screen.findByText("Operational performance")).toBeTruthy();
  expect(screen.getByText("Financial performance")).toBeTruthy();

  const citySelect = screen.getByLabelText("City selection");
  expect(within(citySelect).getByRole("option", { name: "National Overview (All Cities)" })).toBeTruthy();
  expect(within(citySelect).getByRole("option", { name: /Toulel/i })).toBeTruthy();
  expect(within(citySelect).getAllByRole("option")).toHaveLength(15);
  expect(within(citySelect).getAllByRole("option")[1]).toHaveTextContent("Nouakchott");

  const periodSelect = screen.getByLabelText("Reporting period");
  expect(within(periodSelect).getByRole("option", { name: "Today" })).toBeTruthy();
  expect(within(periodSelect).getByRole("option", { name: "Custom period" })).toBeTruthy();
  expect(within(periodSelect).getByRole("option", { name: "All time" })).toBeTruthy();

  expect(screen.getAllByText("Total drivers").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Total riders").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Total couriers").length).toBeGreaterThan(0);
  expect(screen.getByText("360.00 MRU")).toBeTruthy();

  await userEvent.selectOptions(citySelect, "1");
  expect(await screen.findAllByText("100.00 MRU")).toHaveLength(1);
  expect(screen.getByText("10")).toBeTruthy();

  expect(screen.getByText("City ranking")).toBeTruthy();
  await userEvent.click(screen.getByText("City ranking"));
  expect(screen.getByLabelText("Rank cities by")).toBeTruthy();

  expect(screen.getByText("Unassigned accounts")).toBeTruthy();
  expect(screen.queryByRole("columnheader", { name: "YALA earnings" })).toBeNull();
  expect(screen.queryByRole("columnheader", { name: "YALA commissions" })).toBeNull();
});

test("Toulel remains selectable when backend returns no Toulel row", async () => {
  fetchCityOperations.mockImplementation(async (params) => {
    if (params?.report === "performance") {
      return performancePayload(cities.filter((city) => city.name !== "Toulel"));
    }
    return { data: { national: {}, cities } };
  });

  render(<CityOperationsOverview />);
  const citySelect = await screen.findByLabelText("City selection");
  expect(within(citySelect).getByRole("option", { name: /Toulel/i })).toBeTruthy();
});
