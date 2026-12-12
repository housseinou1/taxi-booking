import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import MoosylPaymentPanel from "./MoosylPaymentPanel";
import { fetchMoosylOverview, setMoosylMethod } from "./moosylApi";

jest.mock("../components/guards/AdminActionGuard", () => ({
  __esModule: true,
  default: ({ children }) => children,
}));

jest.mock("./moosylApi", () => ({
  fetchMoosylOverview: jest.fn(),
  setMoosylMethod: jest.fn(),
}));

const OVERVIEW = {
  provider: "moosyl",
  environment: "sandbox",
  mode: "sandbox",
  sandbox: true,
  settlement_enabled: false,
  fee_percent: "1",
  account_linked: false,
  can_manage_methods: true,
  webhook_url: "/payments/webhooks/moosyl/",
  merchant_settlement: {
    bank: "BPM",
    status: "pending_confirmation",
    account_linked: false,
    settlement_enabled: false,
    settled_mru: "0.00",
    outstanding_mru: null,
    last_settlement_at: null,
  },
  statistics: {
    live: {
      successful: 0,
      pending: 0,
      failed: 0,
      refunded: 0,
      collected_mru: "0.00",
      processing_fees_mru: null,
    },
  },
  methods: [
    { code: "bankily", label: "Bankily", active: true, collection: true, payouts: false },
    { code: "sedad", label: "Sedad", active: true, collection: true, payouts: false },
    { code: "masravi", label: "Masrvi", active: false, collection: true, payouts: false },
    { code: "bim_bank", label: "BimBank", active: true, collection: true, payouts: false },
    { code: "bci_pay", label: "BCI Pay", active: true, collection: true, payouts: false },
    { code: "amanty", label: "Amanty", active: true, collection: true, payouts: false },
  ],
  events: { settled: 0, duplicate: 0, ignored: 0, rejected: 0, error: 0 },
  events_sandbox: { settled: 3, duplicate: 1, ignored: 2, rejected: 0, error: 0 },
  recent_events: [
    {
      event_type: "payment-created",
      transaction_id: "YALA-RIDE-1043",
      environment: "sandbox",
      sandbox: true,
      status: "completed",
      amount: "121.00",
      outcome: "settled",
      created_at: "2026-12-12T12:00:00Z",
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
});

test("shows sandbox separately from live settlement", async () => {
  fetchMoosylOverview.mockResolvedValue({ data: OVERVIEW });
  render(<MoosylPaymentPanel />);

  await waitFor(() => expect(screen.getByTestId("moosyl-environment")).toHaveTextContent("Sandbox"));
  expect(screen.getByTestId("moosyl-settlement")).toHaveTextContent("Disabled");
  expect(screen.getByText("Not linked")).toBeInTheDocument();
  expect(screen.queryByText(/yala_iban/i)).not.toBeInTheDocument();
  expect(screen.getByText(/excluded from the figures below/i)).toBeInTheDocument();
});

test("states that Moosyl does not pay drivers or refund through its API", async () => {
  fetchMoosylOverview.mockResolvedValue({ data: OVERVIEW });
  render(<MoosylPaymentPanel />);

  await waitFor(() => expect(screen.getByTestId("moosyl-panel")).toBeInTheDocument());
  expect(screen.getByText(/does not pay drivers, couriers or ambassadors/i)).toBeInTheDocument();
  expect(screen.getByText(/no refund API/i)).toBeInTheDocument();
});

test("shows live webhook counts and keeps the endpoint in technical details", async () => {
  fetchMoosylOverview.mockResolvedValue({ data: OVERVIEW });
  render(<MoosylPaymentPanel />);

  await waitFor(() => expect(screen.getByTestId("moosyl-outcomes")).toBeInTheDocument());
  expect(screen.getByText("Successfully settled")).toBeInTheDocument();
  expect(screen.getByText("Processing errors")).toBeInTheDocument();
  expect(screen.getByTestId("moosyl-webhook-url")).toHaveTextContent("/payments/webhooks/moosyl/");
});

test("lists providers and sandbox events without calling them Paid", async () => {
  fetchMoosylOverview.mockResolvedValue({ data: OVERVIEW });
  render(<MoosylPaymentPanel />);

  await waitFor(() => expect(screen.getByText("YALA-RIDE-1043")).toBeInTheDocument());
  expect(screen.getByText("Bankily")).toBeInTheDocument();
  expect(screen.getAllByText("Separate YALA payout flow").length).toBe(2);
  expect(screen.getByText("Manual only")).toBeInTheDocument();
  expect(screen.getAllByText("Not supported").length).toBeGreaterThan(0);
  expect(screen.getByText("Completed · sandbox")).toBeInTheDocument();
  expect(screen.queryByText(/^Paid$/)).not.toBeInTheDocument();
});

test("asks for confirmation before a CEO changes a payment method", async () => {
  fetchMoosylOverview.mockResolvedValue({ data: OVERVIEW });
  render(<MoosylPaymentPanel />);

  await waitFor(() => expect(screen.getAllByRole("button", { name: "Manage" }).length).toBeGreaterThan(0));
  fireEvent.click(screen.getAllByRole("button", { name: "Manage" })[0]);
  expect(setMoosylMethod).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog", { name: /Deactivate Bankily/i })).toBeInTheDocument();
});

test("shows an empty state before any webhook has arrived", async () => {
  fetchMoosylOverview.mockResolvedValue({
    data: { ...OVERVIEW, recent_events: [] },
  });
  render(<MoosylPaymentPanel />);

  await waitFor(() =>
    expect(screen.getByText(/no moosyl webhooks received yet/i)).toBeInTheDocument()
  );
});

test("surfaces a load failure instead of showing stale data", async () => {
  fetchMoosylOverview.mockRejectedValue(new Error("Forbidden"));
  render(<MoosylPaymentPanel />);

  await waitFor(() => expect(screen.getByText("Forbidden")).toBeInTheDocument());
});
