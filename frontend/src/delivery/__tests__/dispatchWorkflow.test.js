/**
 * Delivery dispatch workflow on the new home screen.
 *
 * The home screen has no inline request list any more, so every incoming or pending
 * request must reach the courier through the single full-screen offer card:
 *   - never lost  (waiting, pre-empted and queued requests are all presented in turn);
 *   - never duplicated (one card at a time, one alert per request, resolved requests
 *     are not shown again).
 * The alert sound (startDeliveryOfferAlertLoop / stopDeliveryOfferAlert) is unchanged.
 */
import React from "react";
import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";

const mockRealtime = { params: null };
const mockServer = { mode: true, available: [], mine: [], declineFails: false, calls: [] };

jest.mock("../DeliveryShared", () => {
  const actual = jest.requireActual("../DeliveryShared");
  return {
    ...actual,
    apiRequest: (url, options = {}) => {
      const method = (options.method || "GET").toUpperCase();
      const { mockServer: s } = global.__dispatchTest;
      s.calls.push(`${method} ${url}`);
      if (url.includes("/deliveries/driver/mode/")) {
        return Promise.resolve({
          delivery_mode_enabled: s.mode,
          delivery_vehicle_type: "motorcycle",
          delivery_cities: [],
        });
      }
      if (url.includes("/deliveries/available/")) {
        return Promise.resolve(s.available.map((d) => ({ ...d })));
      }
      if (url.includes("/deliveries/mine/")) return Promise.resolve(s.mine.map((d) => ({ ...d })));
      const match = url.match(/\/deliveries\/(\d+)\/(decline|offer-timeout|accept)\//);
      if (match && method === "POST") {
        const id = Number(match[1]);
        if (match[2] === "accept") {
          const taken = s.available.find((d) => d.id === id);
          s.available = s.available.filter((d) => d.id !== id);
          const updated = { ...taken, status: "courier_assigned" };
          s.mine = [...s.mine, updated];
          return Promise.resolve(updated);
        }
        if (s.declineFails) return Promise.reject(new Error("offline"));
        s.available = s.available.filter((d) => d.id !== id);
        return Promise.resolve({});
      }
      return Promise.reject(new Error(`unmocked ${method} ${url}`));
    },
  };
});

jest.mock("../useDeliveryCourierRealtime", () => ({
  __esModule: true,
  default: (params) => {
    global.__dispatchTest.mockRealtime.params = params;
  },
}));
jest.mock("../useCourierLocationReporter", () => ({ __esModule: true, default: () => {} }));
jest.mock("../useDeliveryChatUnread", () => ({
  useDeliveryChatUnread: () => ({ unread: 0, setUnread: () => {} }),
}));
jest.mock("../../native/appUpdate", () => ({ setYalaTransactionActive: () => {} }));
// (CRA resets jest.fn implementations between tests, so plain recorders are used.)
jest.mock("../../native/sound", () => ({
  stopDeliveryOfferAlert: () => {
    global.__dispatchTest.sound.stops += 1;
  },
  startDeliveryOfferAlertLoop: (options) => {
    global.__dispatchTest.sound.starts.push(options);
    return Promise.resolve();
  },
  prepareRideRequestAudio: () => {},
}));
jest.mock("../DeliveryUberLayout", () => ({
  DeliveryCourierShell: ({ children, managementPanel }) => (
    <div data-testid="shell">
      {children}
      <div data-testid="management">{managementPanel}</div>
    </div>
  ),
}));
jest.mock("../components/DeliveryCourierHomeSheet", () => ({
  __esModule: true,
  default: ({ showInlineRequests, available }) => (
    <ul data-testid="inline-requests">
      {showInlineRequests ? available.map((d) => <li key={d.id}>inline {d.id}</li>) : null}
    </ul>
  ),
}));
jest.mock("../DeliveryCourierTrip", () => () => <div data-testid="trip" />);
jest.mock("../DeliveryCourierComplete", () => () => null);
jest.mock("../DeliveryChatSheet", () => () => null);
jest.mock("../DeliveryCourierOffer", () => ({
  __esModule: true,
  default: ({ delivery, onAccept, onDecline, onTimeout }) => (
    <div data-testid="offer-card" data-id={delivery.id}>
      offer {delivery.id}
      <button onClick={() => onAccept(delivery)}>accept</button>
      <button onClick={onDecline}>decline</button>
      <button onClick={onTimeout}>timeout</button>
    </div>
  ),
}));

global.__dispatchTest = { mockRealtime, mockServer, sound: { starts: [], stops: 0 } };

import DeliveryCourierDashboard from "../DeliveryCourierDashboard";

const { sound } = global.__dispatchTest;

const offer = (id) => ({
  id,
  status: "requested",
  pickup: `Pickup ${id}`,
  destination: `Dropoff ${id}`,
  fare: "100",
});

const cards = () => screen.queryAllByTestId("offer-card");
const shownIds = () => cards().map((el) => Number(el.getAttribute("data-id")));
const alertedBodies = () => sound.starts.map((o) => o.body);

async function renderOnline(available) {
  mockServer.mode = true;
  mockServer.available = available;
  mockServer.mine = [];
  mockServer.declineFails = false;
  mockServer.calls = [];
  render(<DeliveryCourierDashboard />);
  await waitFor(() => expect(cards().length).toBe(available.length ? 1 : 0));
}

describe("Delivery dispatch workflow", () => {
  beforeEach(() => {
    sound.starts = [];
    sound.stops = 0;
    localStorage.clear();
  });

  it("presents every request that was already waiting, one at a time, each alerted once", async () => {
    await renderOnline([offer(1), offer(2), offer(3)]);
    expect(shownIds()).toEqual([1]);

    fireEvent.click(screen.getByText("decline"));
    await waitFor(() => expect(shownIds()).toEqual([2]));
    expect(cards().length).toBe(1);

    fireEvent.click(screen.getByText("timeout"));
    await waitFor(() => expect(shownIds()).toEqual([3]));

    fireEvent.click(screen.getByText("decline"));
    await waitFor(() => expect(cards().length).toBe(0));

    // one alert per request, in order, no duplicates
    expect(alertedBodies()).toEqual([
      "Pickup 1 → Dropoff 1 · 100 MRU",
      "Pickup 2 → Dropoff 2 · 100 MRU",
      "Pickup 3 → Dropoff 3 · 100 MRU",
    ]);
    expect(sound.stops).toBeGreaterThan(0);
  });

  it("never shows a resolved request again, even when the server still lists it", async () => {
    await renderOnline([offer(1)]);
    mockServer.declineFails = true; // the decline call fails, the server keeps listing it
    fireEvent.click(screen.getByText("decline"));
    await waitFor(() => expect(cards().length).toBe(0));

    // a poll / refresh returns the same request again
    await act(async () => {
      mockRealtime.params.setAvailable([offer(1)]);
    });
    await act(async () => {
      await mockRealtime.params.load();
    });
    expect(cards().length).toBe(0);
    expect(alertedBodies()).toHaveLength(1);
  });

  it("a request pre-empted by a newer one is presented again afterwards (not lost)", async () => {
    await renderOnline([offer(1)]);
    expect(shownIds()).toEqual([1]);

    // request 2 arrives in real time and takes the screen
    mockServer.available = [offer(1), offer(2)];
    await act(async () => {
      mockRealtime.params.setAvailable([offer(1), offer(2)]);
      mockRealtime.params.setDismissedOfferId(null);
      mockRealtime.params.setHighlightedOfferId(2);
    });
    expect(shownIds()).toEqual([2]);
    expect(cards().length).toBe(1);

    fireEvent.click(screen.getByText("decline"));
    await waitFor(() => expect(shownIds()).toEqual([1]));
    expect(cards().length).toBe(1);
  });

  it("a stale highlight for a request another courier took does not block the queue", async () => {
    await renderOnline([offer(1)]);
    mockServer.available = [offer(2)];
    await act(async () => {
      mockRealtime.params.setAvailable([offer(2)]);
    });
    await waitFor(() => expect(shownIds()).toEqual([2]));
    expect(cards().length).toBe(1);
  });

  it("accepting a request shows the trip and does not present it (or any other card) again", async () => {
    await renderOnline([offer(1), offer(2)]);
    fireEvent.click(screen.getByText("accept"));
    await waitFor(() => expect(screen.getByTestId("trip")).toBeInTheDocument());
    expect(cards().length).toBe(0);
    expect(shownIds()).toEqual([]);
  });

  it("the management panel never lists a request that is shown on the offer card", async () => {
    await renderOnline([offer(1)]);
    expect(screen.getByTestId("inline-requests").children).toHaveLength(0);
    fireEvent.click(screen.getByText("decline"));
    await waitFor(() => expect(cards().length).toBe(0));
  });

  it("a request that is re-dispatched after the server dropped it is presented again", async () => {
    await renderOnline([offer(1)]);
    fireEvent.click(screen.getByText("decline"));
    await waitFor(() => expect(cards().length).toBe(0));
    // the server dropped it (decline succeeded); the pruning effect forgets it
    await act(async () => {
      await mockRealtime.params.load();
    });
    mockServer.available = [offer(1)];
    await act(async () => {
      await mockRealtime.params.load();
    });
    await waitFor(() => expect(shownIds()).toEqual([1]));
  });

  it("offline: no request card is shown and no alert is started", async () => {
    mockServer.mode = false;
    mockServer.available = [offer(1)];
    mockServer.mine = [];
    render(<DeliveryCourierDashboard />);
    await waitFor(() => expect(mockServer.calls.some((c) => c.includes("/deliveries/available/"))).toBe(true));
    await act(async () => {});
    expect(cards().length).toBe(0);
    expect(sound.starts).toHaveLength(0);
  });
});
