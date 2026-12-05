/**
 * Driver-facing monthly reward card.
 *
 * Pins the approved presentation contract: 75-trip target, 2 000 MRU reward,
 * progress, remaining trips, eligibility message, and — importantly — that the
 * approved driver home is never broken by a failing promotion endpoint.
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n";

jest.mock("../../auth/authenticatedApi", () => ({
  __esModule: true,
  default: { get: jest.fn() },
}));

import authenticatedApi from "../../auth/authenticatedApi";
import MonthlyRewardCard from "./MonthlyRewardCard";

function renderCard() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MonthlyRewardCard />
    </I18nextProvider>
  );
}

const IN_PROGRESS = {
  available: true,
  program: {
    target_trips: 75,
    reward_amount: "2000.00",
    currency: "MRU",
    name: {
      en: "YALA Monthly Driver Reward",
      fr: "Prime mensuelle des chauffeurs YALA",
      ar: "المكافأة الشهرية لسائقي يالا",
    },
  },
  period: { year: 2026, month: 12, label: "2026-12" },
  qualifying_trips: 48,
  trips_remaining: 27,
  progress_percent: 64,
  status: "in_progress",
  payment_status: "not_eligible",
  reward_amount: "0.00",
  currency: "MRU",
  history: [],
};

beforeEach(() => {
  authenticatedApi.get.mockReset();
});

test("shows the monthly target, progress and remaining trips", async () => {
  authenticatedApi.get.mockResolvedValue({ data: IN_PROGRESS });

  renderCard();

  expect(await screen.findByTestId("monthly-reward-card")).toBeInTheDocument();
  expect(screen.getByTestId("monthly-reward-progress-text")).toHaveTextContent(
    "48/75"
  );
  expect(screen.getByTestId("monthly-reward-status")).toHaveTextContent("27");
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "64");
  expect(authenticatedApi.get).toHaveBeenCalledWith(
    expect.stringContaining("/incentives/monthly-reward/")
  );
});

test("shows the 2 000 MRU reward and the congratulation message when qualified", async () => {
  authenticatedApi.get.mockResolvedValue({
    data: {
      ...IN_PROGRESS,
      qualifying_trips: 75,
      trips_remaining: 0,
      progress_percent: 100,
      status: "qualified",
      reward_amount: "2000.00",
    },
  });

  renderCard();

  expect(await screen.findByTestId("monthly-reward-card")).toBeInTheDocument();
  expect(screen.getByTestId("monthly-reward-status")).toHaveTextContent(
    /2,000 MRU|2000 MRU/
  );
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
});

test("lists previous monthly rewards", async () => {
  authenticatedApi.get.mockResolvedValue({
    data: {
      ...IN_PROGRESS,
      history: [
        { period: "2026-11", qualifying_trips: 81, status: "paid", amount: "2000.00" },
      ],
    },
  });

  renderCard();

  const history = await screen.findByTestId("monthly-reward-history");
  expect(history).toHaveTextContent("2026-11");
  expect(history).toHaveTextContent("81");
});

test("renders nothing when the promotion is not configured", async () => {
  authenticatedApi.get.mockResolvedValue({ data: { available: false } });

  const { container } = renderCard();

  await waitFor(() => expect(authenticatedApi.get).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});

test("renders nothing (and never throws) when the endpoint fails", async () => {
  authenticatedApi.get.mockRejectedValue(new Error("network down"));

  const { container } = renderCard();

  await waitFor(() => expect(authenticatedApi.get).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});
